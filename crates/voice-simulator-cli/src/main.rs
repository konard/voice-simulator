//! `voice-simulator-cli`: the command line tool of the Rust engine.
//!
//! Arguments are parsed by hand (no dependencies besides the core). The
//! commands are `version`, `random`, `render-job` (issue 22, with
//! `--threads` of issue 24) and `kernel-steps` (issue 24).

mod recognition;
mod recognition_model;
mod recognition_rescoring;
mod render_job;
mod sha256;
mod wav_input;

use std::io::{self, BufWriter, Read, Write};
use std::process::ExitCode;
use std::time::Instant;

use voice_simulator_core::random::{hash_seed_utf16, Random};

const USAGE: &str = "\
Usage: voice-simulator-cli <command> [arguments]

Commands:
  features                Print compiled engine feature ids as JSON
  version                 Print the version
  random <seed> <count>   Print <count> values of createRandom(<seed>) of
                          src/random.js, one per line, as the 16 hexadecimal
                          digits of their f64 bits. A seed of decimal digits
                          (with an optional minus sign) is a number, reduced
                          to 32 bits like `seed >>> 0`; any other seed is a
                          string, hashed like hashSeed(string).
  render-job <file> [--threads <n|auto>] [--thread-min-links <n>]
                          Render a job of scripts/write-render-job.mjs
                          (little-endian f64 values: config length, config,
                          model length in bytes, packed voxel model, frame
                          count, frames, sample count) with the renderer of
                          the job (waveguide, 2D sheet or 3D FDTD solver
                          with its model), natively, in one call. Prints
                          the SHA-256 of the samples (their f32
                          little-endian bytes), the number of samples, the
                          seconds the render took, its real-time factor and
                          the threads that stepped the solver. --threads
                          (default 1) steps the 3D solver on <n> threads,
                          or with auto on all cores but one; grids with
                          fewer links than THREAD_MIN_LINKS (or
                          --thread-min-links; 0 gives every grid a team)
                          stay on one thread. The samples are the same
                          bits with any number of threads.
  render-pcm [--threads <n|auto>] [--thread-min-links <n>]
                          Read a render-job from stdin. Write the rendered
                          samples as raw little-endian f32 to stdout.
  kernel-steps <file> <count> [--threads <n|auto>]
                          Render the first 480 samples of a render job of
                          the 3D solver, then time <count> bare steps of
                          its grid (no sources) with a team of <n>
                          threads at any grid size, the kernel of
                          tests/heavy/performance-threads.test.js. Prints
                          the seconds, the steps per second, the threads,
                          the links and cells of the grid and the SHA-256
                          of the bits of the pressure field after the steps
                          (the same with any number of threads).
  recognize <file> [--level <low|medium|high>] [--threads <n|auto>] [--rescore]
                          Read a WAV and print IPA followed by stage times in ms.
                          Default level medium and one thread. Compile with
                          --features parallel for multithreaded recognition.
  help                    Print this help
";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let words: Vec<&str> = args.iter().map(String::as_str).collect();
    match run(&words, &mut io::stdout().lock()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(Failure::Usage(message)) => {
            eprintln!("voice-simulator-cli: {message}\n\n{USAGE}");
            ExitCode::from(2)
        }
        Err(Failure::Job(message)) => {
            eprintln!("voice-simulator-cli: {message}");
            ExitCode::FAILURE
        }
        Err(Failure::Io(error)) if error.kind() == io::ErrorKind::BrokenPipe => ExitCode::SUCCESS,
        Err(Failure::Io(error)) => {
            eprintln!("voice-simulator-cli: {error}");
            ExitCode::FAILURE
        }
    }
}

#[derive(Debug)]
enum Failure {
    Usage(String),
    Job(String),
    Io(io::Error),
}

impl From<io::Error> for Failure {
    fn from(error: io::Error) -> Self {
        Self::Io(error)
    }
}

fn run(args: &[&str], out: &mut impl Write) -> Result<(), Failure> {
    match args {
        ["features"] => {
            let ids = voice_simulator_core::features::features();
            writeln!(
                out,
                "[{}]",
                ids.iter()
                    .map(|id| format!("\"{id}\""))
                    .collect::<Vec<_>>()
                    .join(",")
            )?;
            Ok(())
        }
        ["version"] | ["--version"] | ["-V"] => {
            writeln!(out, "voice-simulator-cli {}", env!("CARGO_PKG_VERSION"))?;
            Ok(())
        }
        ["help"] | ["--help"] | ["-h"] => {
            write!(out, "{USAGE}")?;
            Ok(())
        }
        ["random", seed, count] => {
            let count: u64 = count.parse().map_err(|_| {
                Failure::Usage(format!(
                    "count must be a non-negative integer, got {count:?}"
                ))
            })?;
            let mut random = Random::new(parse_seed(seed));
            let mut out = BufWriter::new(out);
            for _ in 0..count {
                writeln!(out, "{:016x}", random.next().to_bits())?;
            }
            out.flush()?;
            Ok(())
        }
        ["random", ..] => Err(Failure::Usage("random needs <seed> and <count>".into())),
        ["render-job", rest @ ..] => {
            let (file, threads) = parse_render_job(rest)?;
            let bytes = std::fs::read(file)?;
            let job = render_job::parse(&bytes).map_err(Failure::Job)?;
            let started = Instant::now();
            let rendered =
                render_job::render(&job, threads.count, threads.min_links).map_err(Failure::Job)?;
            let seconds = started.elapsed().as_secs_f64();
            let samples = rendered.samples;
            let duration = samples.len() as f64 / job.config.first().copied().unwrap_or(1.0);
            writeln!(out, "sha256 {}", render_job::fingerprint(&samples))?;
            writeln!(out, "samples {}", samples.len())?;
            writeln!(out, "seconds {seconds:.6}")?;
            writeln!(out, "rtf {:.6}", seconds / duration)?;
            writeln!(out, "threads {}", rendered.threads)?;
            Ok(())
        }
        ["render-pcm", rest @ ..] => {
            let (words, threads) = parse_threads_option(rest)?;
            if !words.is_empty() {
                return Err(Failure::Usage("render-pcm reads its job from stdin".into()));
            }
            let mut bytes = Vec::new();
            io::stdin().lock().read_to_end(&mut bytes)?;
            let job = render_job::parse(&bytes).map_err(Failure::Job)?;
            drop(bytes);
            let rendered =
                render_job::render(&job, threads.count, threads.min_links).map_err(Failure::Job)?;
            let mut output = BufWriter::new(out);
            for sample in rendered.samples {
                output.write_all(&sample.to_le_bytes())?;
            }
            output.flush()?;
            Ok(())
        }
        ["kernel-steps", rest @ ..] => {
            let (words, threads) = parse_threads_option(rest)?;
            if threads.min_links.is_some() {
                return Err(Failure::Usage(
                    "kernel-steps starts a team at any grid size; it takes no --thread-min-links"
                        .into(),
                ));
            }
            let [file, count] = words[..] else {
                return Err(Failure::Usage(
                    "kernel-steps needs <file> and <count>".into(),
                ));
            };
            let count: usize = count.parse().map_err(|_| {
                Failure::Usage(format!(
                    "count must be a non-negative integer, got {count:?}"
                ))
            })?;
            let bytes = std::fs::read(file)?;
            let job = render_job::parse(&bytes).map_err(Failure::Job)?;
            let run = render_job::kernel_steps(&job, count, threads.count).map_err(Failure::Job)?;
            writeln!(out, "seconds {:.6}", run.seconds)?;
            writeln!(out, "steps_per_second {:.3}", count as f64 / run.seconds)?;
            writeln!(out, "threads {}", run.threads)?;
            writeln!(out, "links {}", run.links)?;
            writeln!(out, "cells {}", run.cells)?;
            writeln!(out, "field_sha256 {}", run.field_sha256)?;
            Ok(())
        }
        ["recognize", rest @ ..] => recognize(rest, out),
        [] => Err(Failure::Usage("no command given".into())),
        [command, ..] => Err(Failure::Usage(format!("unknown command {command:?}"))),
    }
}

fn recognize(args: &[&str], out: &mut impl Write) -> Result<(), Failure> {
    use voice_simulator_core::recognizer::LEVELS;
    let mut file = None;
    let mut level = LEVELS[1];
    let mut threads = 1;
    let mut rescoring = false;
    let mut rest = args.iter();
    while let Some(&word) = rest.next() {
        if let Some(value) = option_value(word, "--level", &mut rest, "<low|medium|high>")? {
            level = match value {
                "low" => LEVELS[0],
                "medium" => LEVELS[1],
                "high" => LEVELS[2],
                _ => {
                    return Err(Failure::Usage(format!(
                        "unknown recognition level {value:?}"
                    )))
                }
            };
        } else if let Some(value) = option_value(word, "--threads", &mut rest, "<n|auto>")? {
            threads = if value == "auto" {
                if cfg!(feature = "parallel") {
                    std::thread::available_parallelism().map_or(1, |value| value.get().min(8))
                } else {
                    1
                }
            } else {
                parse_threads(value)?
            };
        } else if word == "--rescore" {
            rescoring = true;
        } else if word.starts_with("--") || file.replace(word).is_some() {
            return Err(Failure::Usage(format!(
                "unexpected recognition argument {word:?}"
            )));
        }
    }
    let file = file.ok_or_else(|| Failure::Usage("recognize needs <file>".into()))?;
    let (samples, rate) = wav_input::read(&mut std::fs::File::open(file)?)?;
    let result =
        recognition::recognize(&samples, rate, level, threads, rescoring).map_err(Failure::Job)?;
    writeln!(out, "{}", result.ipa)?;
    for (stage, milliseconds) in result.stages {
        writeln!(out, "{stage} {milliseconds:.3} ms")?;
    }
    Ok(())
}

/// The file and the thread count of `render-job <file> [--threads <n|auto>]`
/// (the option may come first).
fn parse_render_job<'a>(args: &[&'a str]) -> Result<(&'a str, Threads), Failure> {
    let (words, threads) = parse_threads_option(args)?;
    match words[..] {
        [file] => Ok((file, threads)),
        [] => Err(Failure::Usage("render-job needs <file>".into())),
        _ => Err(Failure::Usage("render-job takes one <file>".into())),
    }
}

/// The thread options of a command: `--threads` (1 without it) and
/// `--thread-min-links` (`None` without it: THREAD_MIN_LINKS).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Threads {
    count: usize,
    min_links: Option<usize>,
}

/// The value of option `name` at `word` (`name <value>` or
/// `name=<value>`), `None` when `word` is another word.
fn option_value<'a>(
    word: &'a str,
    name: &str,
    rest: &mut std::slice::Iter<'_, &'a str>,
    usage: &str,
) -> Result<Option<&'a str>, Failure> {
    let Some(value) = word.strip_prefix(name) else {
        return Ok(None);
    };
    match value.strip_prefix('=') {
        Some(value) => Ok(Some(value)),
        None if value.is_empty() => rest
            .next()
            .copied()
            .map(Some)
            .ok_or_else(|| Failure::Usage(format!("{name} needs {usage}"))),
        None => Ok(None),
    }
}

/// The words of `args` and the values of its `--threads <n|auto>` and
/// `--thread-min-links <n>` options (also as `--option=<value>`).
fn parse_threads_option<'a>(args: &[&'a str]) -> Result<(Vec<&'a str>, Threads), Failure> {
    let mut words = Vec::new();
    let mut threads = Threads {
        count: 1,
        min_links: None,
    };
    let mut rest = args.iter();
    while let Some(&word) = rest.next() {
        if let Some(value) = option_value(word, "--threads", &mut rest, "<n|auto>")? {
            threads.count = parse_threads(value)?;
        } else if let Some(value) = option_value(word, "--thread-min-links", &mut rest, "<n>")? {
            threads.min_links = Some(value.parse().map_err(|_| {
                Failure::Usage(format!(
                    "--thread-min-links must be a non-negative integer, got {value:?}"
                ))
            })?);
        } else if word.starts_with("--") {
            return Err(Failure::Usage(format!("unknown option {word:?}")));
        } else {
            words.push(word);
        }
    }
    Ok((words, threads))
}

/// `--threads`: a positive integer, or `auto` for all cores but one.
fn parse_threads(value: &str) -> Result<usize, Failure> {
    if value == "auto" {
        return Ok(render_job::auto_threads());
    }
    match value.parse::<usize>() {
        Ok(threads) if threads > 0 => Ok(threads),
        _ => Err(Failure::Usage(format!(
            "--threads must be a positive integer or auto, got {value:?}"
        ))),
    }
}

/// `hashSeed` of `src/random.js` for a seed typed on the command line.
fn parse_seed(text: &str) -> u32 {
    let digits = text.strip_prefix('-').unwrap_or(text);
    let numeric = !digits.is_empty() && digits.bytes().all(|byte| byte.is_ascii_digit());
    if numeric {
        // `value >>> 0`: the integer modulo 2^32, computed digit by digit so
        // that any length works.
        let magnitude = digits.bytes().fold(0u32, |acc, byte| {
            acc.wrapping_mul(10).wrapping_add(u32::from(byte - b'0'))
        });
        return if text.starts_with('-') {
            magnitude.wrapping_neg()
        } else {
            magnitude
        };
    }
    let units: Vec<u16> = text.encode_utf16().collect();
    hash_seed_utf16(&units)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn output(args: &[&str]) -> String {
        let mut buffer = Vec::new();
        run(args, &mut buffer).expect("command succeeds");
        String::from_utf8(buffer).expect("UTF-8 output")
    }

    #[test]
    fn random_prints_the_bits_of_create_random() {
        // createRandom(1) in Node.js, bits read through a DataView.
        assert_eq!(
            output(&["random", "1", "3"]),
            "3fe410fd5e600000\n3f66693920000000\n3fe0e0d89d600000\n"
        );
    }

    #[test]
    fn seeds_follow_hash_seed() {
        assert_eq!(parse_seed("42"), 42);
        assert_eq!(parse_seed("-1"), u32::MAX);
        assert_eq!(parse_seed("4294967297"), 1);
        // hashSeed('voice') in Node.js.
        assert_eq!(parse_seed("voice"), 2_140_916_217);
        assert_eq!(parse_seed("-"), hash_seed_utf16(&[u16::from(b'-')]));
    }

    #[test]
    fn threads_are_parsed() {
        let parse = |args: &[&'static str]| match parse_render_job(args) {
            Ok(parsed) => parsed,
            Err(error) => panic!("{args:?}: {error:?}"),
        };
        let threads = |count, min_links| Threads { count, min_links };
        assert_eq!(parse(&["job.bin"]), ("job.bin", threads(1, None)));
        assert_eq!(
            parse(&["job.bin", "--threads", "4"]),
            ("job.bin", threads(4, None))
        );
        assert_eq!(
            parse(&["--threads=3", "job.bin"]),
            ("job.bin", threads(3, None))
        );
        assert_eq!(
            parse(&["job.bin", "--threads", "4", "--thread-min-links", "0"]),
            ("job.bin", threads(4, Some(0)))
        );
        assert_eq!(
            parse(&["--thread-min-links=5000", "job.bin"]),
            ("job.bin", threads(1, Some(5000)))
        );
        let (_, auto) = parse(&["job.bin", "--threads", "auto"]);
        assert!(auto.count >= 1);
    }

    #[test]
    fn version_names_the_tool() {
        assert!(output(&["version"]).starts_with("voice-simulator-cli "));
    }

    #[test]
    fn bad_arguments_are_usage_errors() {
        let mut sink = Vec::new();
        assert!(matches!(
            run(&["random", "1"], &mut sink),
            Err(Failure::Usage(_))
        ));
        assert!(matches!(
            run(&["random", "1", "x"], &mut sink),
            Err(Failure::Usage(_))
        ));
        assert!(matches!(run(&["nope"], &mut sink), Err(Failure::Usage(_))));
        for args in [
            &["render-job"][..],
            &["render-job", "job.bin", "--threads"],
            &["render-job", "job.bin", "--threads", "0"],
            &["render-job", "job.bin", "--threads", "many"],
            &["render-job", "job.bin", "--fast"],
            &["render-job", "job.bin", "--threadsx"],
            &["render-job", "job.bin", "--thread-min-links"],
            &["render-job", "job.bin", "--thread-min-links", "-1"],
            &["render-pcm", "job.bin"],
            &["render-pcm", "--threads", "0"],
            &["kernel-steps", "job.bin", "10", "--thread-min-links", "0"],
            &["render-job", "a.bin", "b.bin"],
        ] {
            assert!(
                matches!(run(args, &mut sink), Err(Failure::Usage(_))),
                "{args:?}"
            );
        }
        assert!(matches!(run(&[], &mut sink), Err(Failure::Usage(_))));
    }
}
