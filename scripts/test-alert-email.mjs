// Alert email composition.
//
// The load-bearing test is the first one: the grandfathered subscribers are the
// large group (198 of 203) and their email is the format everything else is
// being moved TO, so unifying must not alter a single byte of what they get.
// That is asserted against the previous implementation read straight out of
// git, not against a copy that could drift.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdtempSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import ts from 'typescript';
import vm from 'node:vm';

const formatMonthDayYear = (iso) => {           // lib/data.ts:934, verbatim
  const [y,m,d] = iso.split('-').map(Number);
  if (!y||!m||!d) return iso;
  return new Date(Date.UTC(y,m-1,d)).toLocaleDateString('en-US',
    {timeZone:'UTC',month:'long',day:'numeric',year:'numeric'});
};

const load = (file, mocks={}) => {
  const m={exports:{}};
  const js=ts.transpileModule(readFileSync(file,'utf8'),
    {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(`(function(require,module,exports,process,console){${js}\n})`,
    {Date,Math,JSON,Object,Array,String,Number,Boolean,RegExp,Intl})
    (n=>{if(n in mocks)return mocks[n];throw Error(n);},m,m.exports,process,{log(){},error(){}});
  return m.exports;
};

// The implementation as it stands on main, for the regression comparison.
const dir = mkdtempSync(join(tmpdir(),'alertmail-'));
const prevPath = join(dir,'prev.ts');
writeFileSync(prevPath, execFileSync('git',['show','origin/main:lib/alertMail.ts'],{encoding:'utf8'}));

const neptuneIndex=p=>Math.min(10,Math.max(1,Math.floor(Math.round(Math.max(0,Math.min(1,p))*100)/10)));
const STATUS_LABEL={Good:'Good',Moderate:'Moderate',Sensitive:'Unhealthy for sensitive groups',Unhealthy:'Unhealthy'};
const statusOf=p=>{const i=neptuneIndex(p);return i>=8?'Unhealthy':i>=6?'Sensitive':i>=4?'Moderate':'Good';};
const prev = load(prevPath, {'./data':{formatMonthDayYear,neptuneIndex,STATUS_LABEL}});
const next = load('lib/alertMail.ts', {'./data':{formatMonthDayYear,neptuneIndex,STATUS_LABEL}});

const B=(code,name,p)=>({code,name,probability:p,status:statusOf(p)});
const DATE='2026-10-13';
const UNSUB='https://dashboard.projectneptune.co/unsubscribe/TOKEN';
const one=[B('DHS114','Hermosa Beach - 26th St',0.71)];
const many=[B('DHS114','Hermosa Beach - 26th St',0.71),B('DHS113','Manhattan Beach - 28th St',0.68),B('DHS116','Redondo Beach',0.55)];

let n=0,bad=0;
const check=(label,fn)=>{ try{fn();console.log(`ok ${++n} - ${label}`);}catch(e){bad++;console.log(`not ok ${++n} - ${label}\n  ${e.message}`);} };

// ---- the regression that protects the 198 --------------------------------
// The board link's UTM query is the one intended difference from main, so it is
// stripped before comparing; every other byte must still match. A no-op once
// main itself carries the UTMs.
const UTM_QS='?utm_source=email&utm_medium=alert&utm_campaign=beach_alert';
// The Neptune Index is the other: each row's reading ("High 71%" became
// "Unhealthy for sensitive groups: 7/10") and the line explaining the figure.
// Both are blanked on each side, so the rest must still match byte for byte.
const READING=/(?:High|Low) \d+%|(?:Good|Moderate|Unhealthy for sensitive groups|Unhealthy): \d+\/10/g;
const NOTE=/(?:The percentage is our estimated chance|Each reading is a Neptune Index from 1 to 10)[\s\S]*?not an actual test result\./g;
const noUtm=(s)=>s.split(UTM_QS).join('').split(UTM_QS.replaceAll('&','&amp;')).join('').replace(READING,'<reading>').replace(NOTE,'<note>');
for (const [label,beaches] of [['one beach',one],['several beaches',many]]) {
  const a = prev.composeAlertEmail(beaches,DATE,'california',UNSUB);
  const b = next.composeAlertEmail(beaches,DATE,'california',UNSUB);
  check(`grandfathered ${label}: subject unchanged`,()=>assert.equal(b.subject,a.subject));
  check(`grandfathered ${label}: HTML byte-identical`,()=>assert.equal(noUtm(b.html),noUtm(a.html)));
  check(`grandfathered ${label}: text byte-identical`,()=>assert.equal(noUtm(b.text),noUtm(a.text)));
}
check('an explicitly empty cleared list is also unchanged',()=>{
  const a = prev.composeAlertEmail(one,DATE,'california',UNSUB);
  const b = next.composeAlertEmail(one,DATE,'california',UNSUB,{cleared:[]});
  assert.equal(noUtm(b.html),noUtm(a.html)); assert.equal(noUtm(b.text),noUtm(a.text));
});

// ---- the board link is tagged for PostHog --------------------------------
{
  const m = next.composeAlertEmail(one,DATE,'california',UNSUB);
  const board='https://dashboard.projectneptune.co/california'+UTM_QS;
  check('board link carries the email UTMs (HTML)',()=>
    assert.ok(m.html.includes(`href="${board.replaceAll('&','&amp;')}"`)));
  check('board link carries the email UTMs (text)',()=>
    assert.ok(m.text.includes(`See the full forecast: ${board}`)));
}

// ---- the new free subscriber: same format, no cleared section ------------
{
  const m = next.composeAlertEmail(one,DATE,'california',UNSUB,{cleared:[],pro:false});
  check('new free gets the grandfathered masthead',()=>
    assert.match(m.html,/PROJECT NEPTUNE \(The Neptune Index\)/));
  check('new free gets the probability table',()=>
    assert.match(m.html,/Hermosa Beach - 26th St[\s\S]*?Unhealthy for sensitive groups: 7\/10/));
  check('new free sees no cleared section',()=>assert.ok(!/Good: \d+\/10/.test(m.html)));
}

// ---- Pro ------------------------------------------------------------------
{
  const cleared=[B('DHS116','Redondo Beach',0.12)];
  const high = next.composeAlertEmail(one,DATE,'california',UNSUB,{pro:true});
  check('Pro swaps only the masthead',()=>{
    assert.match(high.html,/NEPTUNE PRO/);
    assert.ok(!/The Neptune Index/.test(high.html));
    assert.match(high.html,/Unhealthy for sensitive groups: 7\/10/);
  });
  const both = next.composeAlertEmail(one,DATE,'california',UNSUB,{cleared,pro:true});
  check('Pro elevated + cleared: both tables, own subject',()=>{
    assert.equal(both.subject,'Your Neptune beach update');
    assert.match(both.html,/Unhealthy for sensitive groups: 7\/10/);
    assert.match(both.html,/Redondo Beach[\s\S]*?Good: 1\/10/);
  });
  const only = next.composeAlertEmail([],DATE,'california',UNSUB,{cleared,pro:true});
  check('Pro cleared only: back-to-low subject and no High row',()=>{
    assert.equal(only.subject,'Redondo Beach is back to low bacteria levels');
    assert.ok(!/Unhealthy[^:]*: \d+\/10/.test(only.html));
    assert.match(only.html,/Good: 1\/10/);
  });
  const many2 = next.composeAlertEmail([],DATE,'california',UNSUB,{cleared:[cleared[0],B('DHS113','Manhattan Beach - 28th St',0.1)],pro:true});
  check('plural back-to-low subject',()=>
    assert.equal(many2.subject,'2 of your beaches are back to low bacteria levels'));
  check('cleared beaches appear in the plain-text part',()=>
    assert.match(only.text,/Redondo Beach: Good: 1\/10/));
}

// ---- escaping survives the rewrite ---------------------------------------
check('beach names are still HTML-escaped',()=>{
  const m = next.composeAlertEmail([B('X','<script>alert(1)</script>',0.9)],DATE,'california',UNSUB);
  assert.ok(!/<script>/.test(m.html));
  assert.match(m.html,/&lt;script&gt;/);
});

console.log(`\n${n-bad}/${n} alert email checks passed.`);
process.exit(bad?1:0);
