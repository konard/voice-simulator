//! The voxel model of the head, packed by `src/engine/pack-model.js`
//! (`packVoxelModel`) into one byte buffer.
//!
//! Layout. All numbers are little-endian. The buffer starts with
//! [`header::WORDS`] u32 words (the [`header`] indices); the arrays follow
//! in this order, each starting at a multiple of 8 bytes (zero padding):
//!
//! | section            | array                    | type | values               |
//! | ------------------ | ------------------------ | ---- | -------------------- |
//! | dx                 | dx                       | f64  | 1                    |
//! | opening (flag)     | binLength, sample        | f64  | 2                    |
//! |                    | origin                   | f64  | 1                    |
//! |                    | bin starts               | i32  | bins + 1             |
//! |                    | weights                  | f64  | points               |
//! |                    | shares                   | f64  | points               |
//! |                    | heads                    | f64  | points + bins        |
//! |                    | tails                    | f64  | points + bins        |
//! |                    | row of each cell (or -1) | i32  | cells                |
//! |                    | cell weights             | f64  | rows * per           |
//! |                    | cell tails               | f64  | rows * (per + 1)     |
//! | cells              | kind                     | i32  | cells                |
//! |                    | tube (-1 for free air)   | i32  | cells                |
//! |                    | arc                      | f64  | cells                |
//! |                    | point (x, y, z)          | f64  | 3 * cells            |
//! | links              | a, b, kind               | i32  | links each           |
//! | openFaces          | open faces               | f64  | cells                |
//! | boundaryAdmittance | admittance               | f64  | 1                    |
//! | enclosure          | 1 with an enclosure      | f64  | 1                    |
//! | lengths            | tract, nose              | f64  | 2                    |
//! | larynxTravel       | travel (cm)              | f64  | 1                    |
//! | sinuses            | tube, area, length       | f64  | 3 * sinuses          |
//! |                    | opening links per place  | i32  | sinuses * places     |
//! |                    | opening links            | i32  | pouch links          |
//! | landmarks          | lips xyz, nostrils xyz   | f64  | 6                    |
//! | teeth (flag)       | edge, width              | f64  | 2                    |
//! |                    | cells, groups            | i32  | teeth cells each     |
//! | openMasks          | open face bits           | i32  | cells                |
//! | surfaceLoss (flag) | boundary loss factors    | f64  | cells                |
//!
//! Bin `b` of the opening table holds the points `starts[b]..starts[b+1]`
//! of weights and shares, and its heads and tails (one more value each)
//! start at `starts[b] + b`. Only the tract cells have opening rows.
//!
//! `places` ([`header::PLACES`]) is the number of places of the glottis
//! (`sinus.openings.length`, the same for every sinus): the counts list,
//! for each sinus and then each place from the lowest, how many of the
//! opening links (`sinus.openings[place]`, indices into the links) follow.
//! [`Model`] keeps both lists as they are; [`Model::openings`] reads them.

use alloc::vec::Vec;

/// Indices of the u32 header words.
pub mod header {
    /// [`super::MAGIC`].
    pub const MAGIC: usize = 0;
    /// [`super::VERSION`].
    pub const VERSION: usize = 1;
    /// Length of the whole buffer in bytes.
    pub const BYTES: usize = 2;
    /// Number of cells.
    pub const CELLS: usize = 3;
    /// Number of links.
    pub const LINKS: usize = 4;
    /// Number of sinuses.
    pub const SINUSES: usize = 5;
    /// Number of teeth cells.
    pub const TEETH_CELLS: usize = 6;
    /// Sub-cells per tract cell of the opening table.
    pub const OPENING_PER: usize = 7;
    /// Bins of the opening table.
    pub const OPENING_BINS: usize = 8;
    /// Points of all bins of the opening table.
    pub const OPENING_POINTS: usize = 9;
    /// Rows (tract cells) of the opening table.
    pub const OPENING_ROWS: usize = 10;
    /// [`super::flags`] bits.
    pub const FLAGS: usize = 11;
    /// Places of the glottis of every sinus (`sinus.openings.length`).
    pub const PLACES: usize = 12;
    /// Opening links of all sinuses and places.
    pub const POUCH_LINKS: usize = 13;
    /// Header words.
    pub const WORDS: usize = 14;
}

/// Bits of [`header::FLAGS`].
pub mod flags {
    /// The model has an opening table.
    pub const OPENING: u32 = 1;
    /// The model has teeth.
    pub const TEETH: u32 = 2;
    /// There is a per-cell boundary loss table.
    pub const SURFACE_LOSS: u32 = 4;
}

/// 'VSMD' as a little-endian u32.
pub const MAGIC: u32 = 0x444d_5356;
/// Layout version.
pub const VERSION: u32 = 2;

/// Cell kinds (`CELL_*` of voxel-model.js).
pub const CELL_TRACT: u8 = 0;
/// Nasal cavity.
pub const CELL_NOSE: u8 = 1;
/// Free air around the head.
pub const CELL_AIR: u8 = 2;
/// Side branch (sinus).
pub const CELL_SINUS: u8 = 3;

/// Link kinds (`LINK_*` of voxel-model.js).
pub const LINK_INNER: u8 = 0;
/// Lips to free air.
pub const LINK_LIPS: u8 = 1;
/// Nostrils to free air.
pub const LINK_NOSTRILS: u8 = 2;
/// Velopharyngeal port.
pub const LINK_VELUM: u8 = 3;
/// Spherical radiation boundary.
pub const LINK_RADIATION: u8 = 4;
/// Sinus to tract.
pub const LINK_SINUS: u8 = 5;

/// Why a buffer is not a packed model.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ModelError {
    /// Too short, a wrong magic, version or byte count.
    Header,
    /// The arrays do not fit the buffer or the counts.
    Truncated,
    /// A value out of range (a kind, an index or a non-finite number).
    Range,
}

/// The sub-cell table that turns a tract area into the open share of
/// each tract cell (`opening` of voxel-model.js).
#[derive(Clone, Debug, PartialEq)]
pub struct Opening {
    /// Arc length of one bin (cm).
    pub bin_length: f64,
    /// Area of one sub-cell (cm²).
    pub sample: f64,
    /// Arc of the start of the first bin (cm): 0, or below the rest
    /// glottis on a tract that extends into the larynx.
    pub origin: f64,
    /// First point of every bin, and the end.
    pub starts: Vec<usize>,
    /// Weights of the points.
    pub weights: Vec<f64>,
    /// Shares of the points.
    pub shares: Vec<f64>,
    /// Heads of the bins (`points + bins`).
    pub heads: Vec<f64>,
    /// Tails of the bins (`points + bins`).
    pub tails: Vec<f64>,
    /// Row of each cell, `None` for the cells outside the tract.
    pub rows: Vec<Option<usize>>,
    /// Sorted sub-cell weights of the rows (`per` each).
    pub cell_weights: Vec<f64>,
    /// Tails of the rows (`per + 1` each).
    pub cell_tails: Vec<f64>,
    /// Sub-cells per cell.
    pub per: usize,
}

impl Opening {
    /// Number of bins.
    pub fn bins(&self) -> usize {
        self.starts.len() - 1
    }
}

/// A side branch (`sinuses[i]` of voxel-model.js).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sinus {
    /// Tube index of its cells.
    pub tube: i32,
    /// Area (cm²).
    pub area: f64,
    /// Length (cm).
    pub length: f64,
}

/// The incisor cells (`teeth` of voxel-model.js).
#[derive(Clone, Debug, PartialEq)]
pub struct Teeth {
    /// Height of the incisal edge (cm).
    pub edge: f64,
    /// Width of the incisors (cm).
    pub width: f64,
    /// Cells.
    pub cells: Vec<usize>,
    /// Group of each cell.
    pub groups: Vec<i32>,
}

/// The unpacked voxel model.
#[derive(Clone, Debug, PartialEq)]
pub struct Model {
    /// Cell size (cm).
    pub dx: f64,
    /// Sub-cell opening table.
    pub opening: Option<Opening>,
    /// Kind of every cell.
    pub kind: Vec<u8>,
    /// Tube of every cell, -1 in free air.
    pub tube: Vec<i32>,
    /// Arc length of every cell (cm).
    pub arc: Vec<f64>,
    /// Centre of every cell (cm).
    pub point: Vec<[f64; 3]>,
    /// First cell of every link.
    pub link_a: Vec<u32>,
    /// Second cell of every link.
    pub link_b: Vec<u32>,
    /// Kind of every link.
    pub link_kind: Vec<u8>,
    /// Open faces of every cell.
    pub open_faces: Vec<f64>,
    /// Wall admittance per open face.
    pub boundary_admittance: f64,
    /// The model is inside a closed box.
    pub enclosure: bool,
    /// Lengths of the tract and the nose (cm).
    pub lengths: [f64; 2],
    /// How far the glottis may move from its rest place (cm).
    pub larynx_travel: f64,
    /// Side branches.
    pub sinuses: Vec<Sinus>,
    /// Places of the glottis that the pouch openings list.
    pub places: usize,
    /// For each sinus and then each place from the lowest, how many of
    /// [`Self::pouch_links`] open the pouch into the tract there.
    pub pouch_counts: Vec<usize>,
    /// The opening links (`sinus.openings[place]`) in that order.
    pub pouch_links: Vec<usize>,
    /// Centre of the lips (cm).
    pub lips: [f64; 3],
    /// Centre of the nostrils (cm).
    pub nostrils: [f64; 3],
    /// Incisors.
    pub teeth: Option<Teeth>,
    /// Bits of the open faces of every cell (+x, −x, +y, −y, +z, −z).
    pub open_masks: Vec<u32>,
    /// Per-cell boundary loss factors. None for the uniform lining.
    pub surface_loss: Option<Vec<f64>>,
}

struct Reader<'a> {
    bytes: &'a [u8],
    offset: usize,
}

impl Reader<'_> {
    fn take(&mut self, size: usize, count: usize) -> Result<&[u8], ModelError> {
        let length = size.checked_mul(count).ok_or(ModelError::Truncated)?;
        let end = self
            .offset
            .checked_add(length)
            .ok_or(ModelError::Truncated)?;
        let slice = self
            .bytes
            .get(self.offset..end)
            .ok_or(ModelError::Truncated)?;
        self.offset = end.div_ceil(8) * 8;
        Ok(slice)
    }

    fn f64s(&mut self, count: usize) -> Result<Vec<f64>, ModelError> {
        let values: Vec<f64> = self
            .take(8, count)?
            .as_chunks::<8>()
            .0
            .iter()
            .map(|chunk| f64::from_le_bytes(*chunk))
            .collect();
        if values.iter().all(|value| value.is_finite()) {
            Ok(values)
        } else {
            Err(ModelError::Range)
        }
    }

    #[inline(never)]
    fn i32s(&mut self, count: usize) -> Result<Vec<i32>, ModelError> {
        Ok(self
            .take(4, count)?
            .as_chunks::<4>()
            .0
            .iter()
            .map(|chunk| i32::from_le_bytes(*chunk))
            .collect())
    }

    /// Indices below `limit`.
    #[inline(never)]
    fn indices(&mut self, count: usize, limit: usize) -> Result<Vec<usize>, ModelError> {
        self.i32s(count)?
            .into_iter()
            .map(|value| match usize::try_from(value) {
                Ok(index) if index < limit => Ok(index),
                _ => Err(ModelError::Range),
            })
            .collect()
    }
}

/// Appends arrays the way [`Reader`] reads them.
struct Writer {
    bytes: Vec<u8>,
}

impl Writer {
    /// Zeros up to the next multiple of 8 bytes.
    fn pad(&mut self) {
        self.bytes.resize(self.bytes.len().div_ceil(8) * 8, 0);
    }

    // Not inlined: pack writes some forty arrays, and the copies inlined
    // into it cost kilobytes of WebAssembly for a function only tests call.
    #[inline(never)]
    fn f64s(&mut self, values: &[f64]) {
        self.bytes
            .extend(values.iter().flat_map(|value| value.to_le_bytes()));
        self.pad();
    }

    #[inline(never)]
    fn i32s(&mut self, values: &[i32]) {
        self.bytes
            .extend(values.iter().flat_map(|value| value.to_le_bytes()));
        self.pad();
    }

    #[inline(never)]
    fn indices(&mut self, values: &[usize]) {
        let values: Vec<i32> = values.iter().map(|&value| value as i32).collect();
        self.i32s(&values);
    }
}

fn word(bytes: &[u8], index: usize) -> Result<usize, ModelError> {
    let start = 4 * index;
    let chunk = bytes.get(start..start + 4).ok_or(ModelError::Header)?;
    let value = u32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]);
    usize::try_from(value).map_err(|_| ModelError::Header)
}

fn read_opening(reader: &mut Reader, bytes: &[u8], cells: usize) -> Result<Opening, ModelError> {
    let per = word(bytes, header::OPENING_PER)?;
    let bins = word(bytes, header::OPENING_BINS)?;
    let points = word(bytes, header::OPENING_POINTS)?;
    let rows = word(bytes, header::OPENING_ROWS)?;
    if per == 0 || bins == 0 {
        return Err(ModelError::Range);
    }
    let pair = reader.f64s(2)?;
    let origin = reader.f64s(1)?[0];
    let starts = reader.indices(bins + 1, points + 1)?;
    if starts[0] != 0 || starts[bins] != points || starts.windows(2).any(|w| w[0] > w[1]) {
        return Err(ModelError::Range);
    }
    let weights = reader.f64s(points)?;
    let shares = reader.f64s(points)?;
    let heads = reader.f64s(points + bins)?;
    let tails = reader.f64s(points + bins)?;
    let rows_of_cells = reader
        .i32s(cells)?
        .into_iter()
        .map(|row| match row {
            -1 => Ok(None),
            _ => match usize::try_from(row) {
                Ok(index) if index < rows => Ok(Some(index)),
                _ => Err(ModelError::Range),
            },
        })
        .collect::<Result<Vec<_>, _>>()?;
    let cell_weights = reader.f64s(rows * per)?;
    let cell_tails = reader.f64s(rows * (per + 1))?;
    Ok(Opening {
        bin_length: pair[0],
        sample: pair[1],
        origin,
        starts,
        weights,
        shares,
        heads,
        tails,
        rows: rows_of_cells,
        cell_weights,
        cell_tails,
        per,
    })
}

fn triple(values: &[f64]) -> [f64; 3] {
    [values[0], values[1], values[2]]
}

impl Model {
    /// Read a buffer written by `packVoxelModel`.
    pub fn unpack(bytes: &[u8]) -> Result<Self, ModelError> {
        if word(bytes, header::MAGIC)? != MAGIC as usize
            || word(bytes, header::VERSION)? != VERSION as usize
            || word(bytes, header::BYTES)? != bytes.len()
        {
            return Err(ModelError::Header);
        }
        let cells = word(bytes, header::CELLS)?;
        let links = word(bytes, header::LINKS)?;
        let sinuses = word(bytes, header::SINUSES)?;
        let teeth_cells = word(bytes, header::TEETH_CELLS)?;
        let model_flags = word(bytes, header::FLAGS)? as u32;
        let mut reader = Reader {
            bytes,
            offset: (4 * header::WORDS).div_ceil(8) * 8,
        };
        let dx = reader.f64s(1)?[0];
        if dx <= 0.0 {
            return Err(ModelError::Range);
        }
        let opening = if model_flags & flags::OPENING != 0 {
            Some(read_opening(&mut reader, bytes, cells)?)
        } else {
            None
        };
        let kind = reader
            .i32s(cells)?
            .into_iter()
            .map(|kind| match u8::try_from(kind) {
                Ok(kind) if kind <= CELL_SINUS => Ok(kind),
                _ => Err(ModelError::Range),
            })
            .collect::<Result<Vec<_>, _>>()?;
        let tube = reader.i32s(cells)?;
        let arc = reader.f64s(cells)?;
        let point = reader.f64s(3 * cells)?.as_chunks::<3>().0.to_vec();
        let to_u32 = |values: Vec<usize>| values.into_iter().map(|v| v as u32).collect();
        let link_a: Vec<u32> = to_u32(reader.indices(links, cells)?);
        let link_b: Vec<u32> = to_u32(reader.indices(links, cells)?);
        let link_kind = reader
            .i32s(links)?
            .into_iter()
            .map(|kind| match u8::try_from(kind) {
                Ok(kind) if kind <= LINK_SINUS => Ok(kind),
                _ => Err(ModelError::Range),
            })
            .collect::<Result<Vec<_>, _>>()?;
        let open_faces = reader.f64s(cells)?;
        let boundary_admittance = reader.f64s(1)?[0];
        let enclosure = reader.f64s(1)?[0] != 0.0;
        let lengths = reader.f64s(2)?;
        let larynx_travel = reader.f64s(1)?[0];
        let sinuses = reader
            .f64s(3 * sinuses)?
            .as_chunks::<3>()
            .0
            .iter()
            .map(|[tube, area, length]| Sinus {
                tube: *tube as i32,
                area: *area,
                length: *length,
            })
            .collect::<Vec<_>>();
        let places = word(bytes, header::PLACES)?;
        let pouch_links = word(bytes, header::POUCH_LINKS)?;
        let pouch_counts = reader.indices(sinuses.len() * places, pouch_links + 1)?;
        if pouch_counts.iter().sum::<usize>() != pouch_links {
            return Err(ModelError::Range);
        }
        let pouch_links = reader.indices(pouch_links, links)?;
        let landmarks = reader.f64s(6)?;
        let teeth = if model_flags & flags::TEETH != 0 {
            let size = reader.f64s(2)?;
            Some(Teeth {
                edge: size[0],
                width: size[1],
                cells: reader.indices(teeth_cells, cells)?,
                groups: reader.i32s(teeth_cells)?,
            })
        } else {
            None
        };
        let open_masks = reader
            .i32s(cells)?
            .into_iter()
            .map(|mask| mask as u32)
            .collect();
        let surface_loss = if model_flags & flags::SURFACE_LOSS != 0 {
            let factors = reader.f64s(cells)?;
            if factors.iter().any(|v| !(0.0..=3.0).contains(v)) {
                return Err(ModelError::Range);
            }
            Some(factors)
        } else {
            None
        };
        if reader.offset != bytes.len() {
            return Err(ModelError::Truncated);
        }
        if let Some(opening) = &opening {
            let missing = kind
                .iter()
                .zip(&opening.rows)
                .any(|(&kind, row)| kind == CELL_TRACT && row.is_none());
            if missing {
                return Err(ModelError::Range);
            }
        }
        Ok(Model {
            dx,
            opening,
            kind,
            tube,
            arc,
            point,
            link_a,
            link_b,
            link_kind,
            open_faces,
            boundary_admittance,
            enclosure,
            lengths: [lengths[0], lengths[1]],
            larynx_travel,
            sinuses,
            places,
            pouch_counts,
            pouch_links,
            lips: triple(&landmarks[..3]),
            nostrils: triple(&landmarks[3..]),
            teeth,
            open_masks,
            surface_loss,
        })
    }

    /// The buffer `packVoxelModel` writes for this model: `unpack` and
    /// `pack` round-trip byte for byte.
    pub fn pack(&self) -> Vec<u8> {
        let mut words = [0_u32; header::WORDS];
        let mut writer = Writer { bytes: Vec::new() };
        writer.bytes.resize((4 * header::WORDS).div_ceil(8) * 8, 0);
        writer.f64s(&[self.dx]);
        let mut model_flags = 0;
        if let Some(opening) = &self.opening {
            model_flags |= flags::OPENING;
            let bins = opening.bins();
            words[header::OPENING_PER] = opening.per as u32;
            words[header::OPENING_BINS] = bins as u32;
            words[header::OPENING_POINTS] = opening.starts[bins] as u32;
            words[header::OPENING_ROWS] = (opening.cell_weights.len() / opening.per) as u32;
            writer.f64s(&[opening.bin_length, opening.sample]);
            writer.f64s(&[opening.origin]);
            writer.indices(&opening.starts);
            writer.f64s(&opening.weights);
            writer.f64s(&opening.shares);
            writer.f64s(&opening.heads);
            writer.f64s(&opening.tails);
            let rows: Vec<i32> = opening
                .rows
                .iter()
                .map(|row| row.map_or(-1, |row| row as i32))
                .collect();
            writer.i32s(&rows);
            writer.f64s(&opening.cell_weights);
            writer.f64s(&opening.cell_tails);
        }
        let kind: Vec<i32> = self.kind.iter().map(|&kind| i32::from(kind)).collect();
        writer.i32s(&kind);
        writer.i32s(&self.tube);
        writer.f64s(&self.arc);
        writer.f64s(self.point.as_flattened());
        let to_i32 = |values: &[u32]| -> Vec<i32> { values.iter().map(|&v| v as i32).collect() };
        writer.i32s(&to_i32(&self.link_a));
        writer.i32s(&to_i32(&self.link_b));
        let link_kind: Vec<i32> = self.link_kind.iter().map(|&kind| i32::from(kind)).collect();
        writer.i32s(&link_kind);
        writer.f64s(&self.open_faces);
        writer.f64s(&[self.boundary_admittance]);
        writer.f64s(&[if self.enclosure { 1.0 } else { 0.0 }]);
        writer.f64s(&self.lengths);
        writer.f64s(&[self.larynx_travel]);
        let sinuses: Vec<f64> = self
            .sinuses
            .iter()
            .flat_map(|sinus| [f64::from(sinus.tube), sinus.area, sinus.length])
            .collect();
        writer.f64s(&sinuses);
        writer.indices(&self.pouch_counts);
        writer.indices(&self.pouch_links);
        words[header::PLACES] = self.places as u32;
        words[header::POUCH_LINKS] = self.pouch_links.len() as u32;
        writer.f64s(&self.lips);
        writer.f64s(&self.nostrils);
        if let Some(teeth) = &self.teeth {
            model_flags |= flags::TEETH;
            words[header::TEETH_CELLS] = teeth.cells.len() as u32;
            writer.f64s(&[teeth.edge, teeth.width]);
            writer.indices(&teeth.cells);
            writer.i32s(&teeth.groups);
        }
        writer.i32s(&to_i32(&self.open_masks));
        if let Some(factors) = &self.surface_loss {
            model_flags |= flags::SURFACE_LOSS;
            writer.f64s(factors);
        }
        words[header::MAGIC] = MAGIC;
        words[header::VERSION] = VERSION;
        words[header::BYTES] = writer.bytes.len() as u32;
        words[header::CELLS] = self.cells() as u32;
        words[header::LINKS] = self.links() as u32;
        words[header::SINUSES] = self.sinuses.len() as u32;
        words[header::FLAGS] = model_flags;
        for (index, word) in words.iter().enumerate() {
            writer.bytes[4 * index..4 * index + 4].copy_from_slice(&word.to_le_bytes());
        }
        writer.bytes
    }

    /// Number of cells.
    pub fn cells(&self) -> usize {
        self.kind.len()
    }

    /// Number of links.
    pub fn links(&self) -> usize {
        self.link_a.len()
    }

    /// A caller can construct Model directly without going through unpack.
    pub(super) fn valid_surface(&self) -> bool {
        self.surface_loss.as_ref().is_none_or(|values| {
            values.len() == self.cells() && values.iter().all(|v| (0.0..=3.0).contains(v))
        })
    }

    /// The links that open sinus `sinus` into the tract at place `place`
    /// of the glottis (`sinus.openings[place] ?? []`).
    pub fn openings(&self, sinus: usize, place: usize) -> &[usize] {
        if place >= self.places {
            return &[];
        }
        let row = sinus * self.places + place;
        let start: usize = self.pouch_counts[..row].iter().sum();
        &self.pouch_links[start..start + self.pouch_counts[row]]
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use alloc::vec;

    /// A two-cell model by hand, the way packVoxelModel lays it out.
    fn packed() -> Vec<u8> {
        let mut words = [0_u32; header::WORDS];
        words[header::MAGIC] = MAGIC;
        words[header::VERSION] = VERSION;
        words[header::CELLS] = 2;
        words[header::LINKS] = 1;
        words[header::SINUSES] = 1;
        words[header::PLACES] = 2;
        words[header::POUCH_LINKS] = 1;
        let mut bytes: Vec<u8> = words.iter().flat_map(|w| w.to_le_bytes()).collect();
        let f64s = |bytes: &mut Vec<u8>, values: &[f64]| {
            bytes.extend(values.iter().flat_map(|v| v.to_le_bytes()));
            bytes.resize(bytes.len().div_ceil(8) * 8, 0);
        };
        let i32s = |bytes: &mut Vec<u8>, values: &[i32]| {
            bytes.extend(values.iter().flat_map(|v| v.to_le_bytes()));
            bytes.resize(bytes.len().div_ceil(8) * 8, 0);
        };
        f64s(&mut bytes, &[1.0]);
        i32s(&mut bytes, &[1, 2]);
        i32s(&mut bytes, &[1, -1]);
        f64s(&mut bytes, &[0.5, 0.0]);
        f64s(&mut bytes, &[0.0, 0.0, 0.0, 1.0, 0.0, 0.0]);
        i32s(&mut bytes, &[0]);
        i32s(&mut bytes, &[1]);
        i32s(&mut bytes, &[LINK_NOSTRILS as i32]);
        f64s(&mut bytes, &[0.0, 2.0]);
        f64s(&mut bytes, &[1.0]);
        f64s(&mut bytes, &[0.0]);
        f64s(&mut bytes, &[16.0, 10.0]);
        f64s(&mut bytes, &[0.5]);
        f64s(&mut bytes, &[3.0, 0.25, 2.0]);
        i32s(&mut bytes, &[0, 1]);
        i32s(&mut bytes, &[0]);
        f64s(&mut bytes, &[1.0, 2.0, 3.0, 4.0, 5.0, 6.0]);
        i32s(&mut bytes, &[0, 3]);
        let length = bytes.len() as u32;
        bytes[4 * header::BYTES..4 * header::BYTES + 4].copy_from_slice(&length.to_le_bytes());
        bytes
    }

    #[test]
    fn unpacks_a_model() {
        let model = Model::unpack(&packed()).unwrap();
        assert_eq!(model.cells(), 2);
        assert_eq!(model.links(), 1);
        assert_eq!(model.kind, vec![CELL_NOSE, CELL_AIR]);
        assert_eq!(model.point[1], [1.0, 0.0, 0.0]);
        assert_eq!(model.link_kind, vec![LINK_NOSTRILS]);
        assert_eq!(model.lengths, [16.0, 10.0]);
        assert_eq!(model.larynx_travel, 0.5);
        assert_eq!(model.openings(0, 0), &[] as &[usize]);
        assert_eq!(model.openings(0, 1), &[0]);
        assert_eq!(model.openings(0, 2), &[] as &[usize]);
        assert_eq!(model.nostrils, [4.0, 5.0, 6.0]);
        assert_eq!(model.open_masks, vec![0, 3]);
        assert!(model.opening.is_none() && model.teeth.is_none());
        assert_eq!(model.pack(), packed());
    }

    #[test]
    fn optional_surface_table_round_trips_and_rejects_invalid_losses() {
        let mut model = Model::unpack(&packed()).unwrap();
        assert!(model.surface_loss.is_none());
        model.surface_loss = Some(vec![1.3, 1.0]);
        assert_eq!(Model::unpack(&model.pack()), Ok(model.clone()));
        for bad in [-0.1, 3.1, f64::NAN] {
            model.surface_loss = Some(vec![bad, 1.0]);
            assert!(!model.valid_surface());
            assert_eq!(Model::unpack(&model.pack()), Err(ModelError::Range));
        }
        model.surface_loss = Some(vec![0.5]);
        assert!(!model.valid_surface());
        assert_eq!(Model::unpack(&model.pack()), Err(ModelError::Truncated));
    }

    #[test]
    fn refuses_a_bad_buffer() {
        let bytes = packed();
        assert_eq!(Model::unpack(&bytes[..8]), Err(ModelError::Header));
        let mut longer = bytes.clone();
        longer.extend([0; 8]);
        assert_eq!(Model::unpack(&longer), Err(ModelError::Header));
        let mut link = bytes.clone();
        // The first link points past the cells.
        let at = 56 + 8 + 8 + 8 + 16 + 48;
        link[at..at + 4].copy_from_slice(&7_i32.to_le_bytes());
        assert_eq!(Model::unpack(&link), Err(ModelError::Range));
        let mut opening = bytes.clone();
        // The opening link of the sinus is not a link.
        let at = bytes.len() - 8 - 48 - 8;
        opening[at..at + 4].copy_from_slice(&1_i32.to_le_bytes());
        assert_eq!(Model::unpack(&opening), Err(ModelError::Range));
    }
}
