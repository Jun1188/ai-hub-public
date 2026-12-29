'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const kit = require('../../src/core/creation-web/web-kit');
const {project} = require('../../src/core/frames/frame-schedule');
const {readEvents} = require('../../src/core/frames/windows-events');
const {assertFrame} = require('./device-key-delivery');

function register({handle, window}) {
  handle('publicTools:importSkill', async () => {
    const choice=await require('electron').dialog.showOpenDialog(window(),{
      title:'보관함에 추가할 단일 Markdown 스킬 선택',properties:['openFile'],filters:[{name:'Markdown',extensions:['md']}]});
    if(choice.canceled) return null;
    assertFrame();
    const file=choice.filePaths[0];
    if(!/^[a-z]:[\\/]/i.test(file) || !/\.md$/i.test(file)) throw Error('로컬 Markdown 파일을 선택하세요.');
    const info=await fs.lstat(file);
    if(!info.isFile() || info.size>1024*1024) throw Error('1 MiB 이하 단일 문서만 등록할 수 있습니다.');
    require('../../src/core/prompt-safety').assertNoSecrets(await fs.readFile(file,'utf8'));
    return require('../../src/core/skills').install(file,['public-library']);
  });
  handle('publicTools:schedule', project);
  handle('publicTools:events', (text, pid) => {
    const {events, totals} = readEvents(text, {pid, startUs:0, endUs:1e12});
    return {...totals, count:events.length, threads:new Set(events.map(e => e.tid)).size};
  });
  handle('publicTools:portfolio', async (title, section, save) => {
    if (typeof title !== 'string' || title.length > 80 ||
        !kit.blocks.some(b => b.id === section)) throw Error('제목과 섹션을 확인하세요.');
    const files = kit.create(title);
    const block = kit.fragment(section, 'extra');
    files['index.html'] = files['index.html'].replace('<!--hub:sections-->', () => block.html);
    files['style.css'] += '\n' + block.css;
    if (save !== true) {
      return files['index.html'].replace('<link rel="stylesheet" href="style.css">', () => '<style>'+files['style.css']+'</style>')
        .replace('<script src="app.js" defer></script>', '');
    }
    assertFrame();
    const choice = await require('electron').dialog.showOpenDialog(window(), {
      title:'새 포트폴리오 폴더를 만들 위치', properties:['openDirectory']
    });
    if (choice.canceled) return null;
    assertFrame();
    const root = await fs.mkdtemp(path.join(choice.filePaths[0], 'Portfolio-'));
    try {
      await fs.mkdir(path.join(root, 'projects'));
      for (const [name, text] of Object.entries(files)) {
        assertFrame();
        await fs.writeFile(path.join(root, name), text, {flag:'wx'});
      }
      return root;
    } catch {
      throw Error('저장이 중단되었습니다. 일부 파일이 남아 있을 수 있습니다. ' + root);
    }
  });
}
module.exports = {register};
