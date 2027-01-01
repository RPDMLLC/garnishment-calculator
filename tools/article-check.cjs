#!/usr/bin/env node
/**
 * Article ↔ calculator consistency guard.
 *
 * The golden snapshot verifies the CALCULATOR. This verifies the PROSE: every state
 * "-wage-garnishment-laws-explained" article must cite the same minimum wage as
 * states.json and the same worked-example garnishment amounts the engine produces.
 * Catches the failure where an article silently describes the wrong law (e.g. Arizona
 * showing federal 25%/$217.50 when the engine/law is Prop-209 10%/$939).
 *
 *   node tools/article-check.cjs        # standalone: exit 1 on any mismatch
 *   (also called from tools/test-calc.cjs so it runs on every build/QA)
 */
const path = require('path');
const GCMath = require(path.join(__dirname, '..', 'lib', 'garnish-math.cjs'));
const states = require(path.join(__dirname, '..', 'src', 'data', 'states.json'));
const blogs = require(path.join(__dirname, '..', 'src', 'data', 'blogs.json'));

function check() {
  const bySlug = {};
  for (const b of blogs) bySlug[b.slug] = b;
  const problems = [];
  let checked = 0;

  for (const slug of Object.keys(states)) {
    const st = states[slug];
    const art = bySlug[`${slug}-wage-garnishment-laws-explained`];
    if (!art) continue;
    const c = art.content;
    checked++;

    // 1) Minimum wage cited in the worked-example floor line must match states.json
    //    (or be the federal $7.25 baseline, which federal-floor states legitimately cite).
    const fl = c.match(/protected floor of \$[\d,]+(?:\.\d+)?\s*per week \(\d+× the .+? minimum wage of \$([\d.]+)\/hour\)/);
    if (fl) {
      const w = parseFloat(fl[1]);
      if (Math.abs(w - st.stateMinimumWage) > 0.005 && Math.abs(w - 7.25) > 0.005) {
        problems.push(`${slug}: floor line cites $${w}/hr but states.json has $${st.stateMinimumWage}`);
      }
    }

    // 2) Every worked-example table row (gross -> cited max) must match the engine.
    const tb = c.match(/<tbody>(<tr><td>\$600\.00<\/td>.*?)<\/tbody>/);
    if (tb) {
      const rows = [...tb[1].matchAll(/<td>\$([\d,]+(?:\.\d+)?)<\/td><td>\$[\d,]+(?:\.\d+)?<\/td><td><strong>\$([\d,]+(?:\.\d+)?)<\/strong><\/td>/g)];
      for (const m of rows) {
        const gross = parseFloat(m[1].replace(/,/g, ''));
        const cited = parseFloat(m[2].replace(/,/g, ''));
        const eng = GCMath.calculate({ ...st, slug }, { gross, frequency: 'weekly', type: 'consumer' }).max;
        if (Math.abs(cited - eng) > 0.01) {
          problems.push(`${slug}: worked example at $${gross} gross cites $${cited} but engine = $${eng}`);
        }
      }
    }
  }
  return { checked, problems };
}

module.exports = { check };

if (require.main === module) {
  const { checked, problems } = check();
  if (problems.length) {
    console.log(`ARTICLE/CALCULATOR MISMATCH — ${problems.length} issue(s) across ${checked} state articles:`);
    for (const p of problems) console.log('  ' + p);
    process.exit(1);
  }
  console.log(`PASS article consistency: ${checked} state articles match the calculator engine.`);
}
