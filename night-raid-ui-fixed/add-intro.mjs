// Adds the title screen to App.tsx, unless App already shows it.
import {readFileSync, writeFileSync} from 'node:fs';
let app = readFileSync('App.tsx', 'utf8');
const anchor = '<SlowMusic';
if (app.includes('GameIntro')) console.log('App already shows the intro.');
else if (!app.includes(anchor)) throw new Error('Could not find where to add the intro');
else {
  app = "import {IntroOnce} from './components/GameIntro';\n" + app.replace(anchor, '<IntroOnce />\n      ' + anchor);
  writeFileSync('App.tsx', app);
  console.log('Intro added.');
}
