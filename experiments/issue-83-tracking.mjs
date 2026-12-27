/** Inspect drift during the 20 s minimum-settings session. Unlicense. */
import { loadEngine, ROWS } from '../scripts/lowest-rows.mjs';

const engine = await loadEngine(process.argv[2] ?? 'js');
if (engine.unavailable) {
  throw new Error(engine.unavailable);
}
const result = await ROWS.session({
  engine,
  limit: Number(process.argv[3] ?? 1),
  profile(message) {
    if (message.startsWith('Live tracking')) {
      console.log(message);
    }
  },
});
console.log(JSON.stringify(result.cases));
