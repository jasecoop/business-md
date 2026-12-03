import { runAgent } from "../../../scripts/agent-cli.mjs";
const fail = (error) => { console.error(error.message); process.exitCode = 1; };
try { Promise.resolve(runAgent("footwear-example", process.argv.slice(2))).then((output) => console.log(output), fail); }
catch (error) { fail(error); }
