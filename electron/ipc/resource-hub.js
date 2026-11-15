// 리소스 허브 IPC(rh:*). 분류별 종합 현황, 자산함, voicebox 조작, ComfyUI 결과 수집, 합치기 결과 저장, 엔진 묶음 내보내기.
// 파일을 고르거나 내보낼 폴더를 정하는 일은 여기서 대화상자로 묻는다(렌더러가 임의 경로를 넘기지 않게).
'use strict';
const path = require('path');

const PREVIEW_BYTES = 24 * 1024 * 1024;
const core = (name) => require('../../src/core/resource-hub/' + name);

function register(ctx) {
  const { dialog } = require('electron');
  const pickFile = async (title, extensions) => {
    const r = await dialog.showOpenDialog(ctx.window(), { title, properties: ['openFile'], filters: extensions ? [{ name: title, extensions }] : undefined });
    return r.canceled ? null : r.filePaths[0];
  };
  const box = (value) => String(value || 'default');

  ctx.handle('rh:overview', (b) => core('overview').snapshot(box(b)));
  ctx.handle('rh:boxes', () => core('assets').boxes());
  ctx.handle('rh:assets', (b, opts = {}) => core('assets').list(box(b), { category: opts.category }));
  ctx.handle('rh:import', async (b, category) => {
    const c = core('categories').get(String(category));
    const file = await pickFile(c.label + ' 가져오기', Object.keys(c.types));
    if (!file) return { cancelled: true };
    return core('assets').add(box(b), { from: file, category: String(category), source: { tool: 'import', ref: path.basename(file) } });
  });
  // 미리보기: 작은 파일만 data URL로 준다(렌더러에 로컬 경로를 열지 않는다).
  ctx.handle('rh:preview', async (b, id) => {
    const { item, path: file } = await core('assets').pathOf(box(b), String(id));
    if (item.bytes > PREVIEW_BYTES) return { item, tooLarge: true };
    const data = await require('fs').promises.readFile(file);
    return { item, url: `data:${item.mime};base64,${data.toString('base64')}` };
  });
  ctx.handle('rh:remove', async (b, id) => {
    const { item } = await core('assets').pathOf(box(b), String(id));
    const choice = await dialog.showMessageBox(ctx.window(), { type: 'question', title: '자산 옮기기', message: `${item.name}을 자산함의 휴지통(.trash)으로 옮길까요?`, detail: '파일은 지우지 않고 옮깁니다.', buttons: ['취소', '옮기기'], defaultId: 0, cancelId: 0, noLink: true });
    if (choice.response !== 1) return { cancelled: true };
    return core('assets').remove(box(b), item.id);
  });

  ctx.handle('rh:voiceStatus', () => core('voicebox').status());
  // voicebox 화면은 웹으로 제공되지 않아(Tauri 앱) Hub 안에 띄우지 않고 설치된 앱 창을 연다.
  ctx.handle('rh:voiceOpen', async () => {
    const fs = require('fs'), exe = path.join(process.env.LOCALAPPDATA || '', 'Voicebox', 'voicebox.exe');
    if (!process.env.LOCALAPPDATA || !fs.existsSync(exe)) throw new Error('voicebox가 이 PC에 설치되어 있지 않습니다(%LOCALAPPDATA%\\Voicebox).');
    const child = require('child_process').spawn(exe, [], { detached: true, stdio: 'ignore', windowsHide: false });
    child.unref();
    return { started: true };
  });
  ctx.handle('rh:voiceProfiles', () => core('voicebox').profiles());
  ctx.handle('rh:voiceClone', async (input = {}) => {
    const samplePath = await pickFile('참조 음성 선택', ['wav', 'mp3', 'flac', 'ogg', 'm4a', 'webm']);
    if (!samplePath) return { cancelled: true };
    return core('voicebox').clone({ name: input.name, language: input.language, referenceText: input.referenceText, samplePath });
  });
  ctx.handle('rh:voiceGenerate', (input = {}) => core('voicebox').generate(input));
  ctx.handle('rh:voicePoll', (id) => core('voicebox').poll(String(id)));
  ctx.handle('rh:voiceCollect', (b, input = {}) => core('voicebox').collect(box(b), input));

  ctx.handle('rh:comfyCollect', (b, input = {}) => core('comfy-outputs').collect(box(b), input));

  ctx.handle('rh:plan', (kind, input = {}, opts = {}) => {
    const compose = core('compose');
    if (kind === 'sprite-sheet') return compose.spriteSheet(input, opts);
    if (kind === 'audio-mix') return compose.audioMix(input, opts);
    if (kind === 'image-voice-video') return compose.imageVoiceVideo(input, opts);
    throw new Error('알 수 없는 합치기: ' + kind);
  });
  // 화면이 렌더링한 합친 결과(PNG·WAV·WebM)를 재료 자산(parents)과 계획을 출처로 붙여 저장한다.
  ctx.handle('rh:saveComposed', (b, input = {}) => {
    if (typeof input.base64 !== 'string' || !/^[a-z0-9+/=]+$/i.test(input.base64)) throw new Error('합친 결과 데이터가 없습니다.');
    return core('assets').add(box(b), { name: input.name, data: Buffer.from(input.base64, 'base64'), category: input.category,
      parents: Array.isArray(input.parents) ? input.parents.map(String) : [], source: { tool: 'compose', ref: String(input.kind || ''), params: input.plan } });
  });
  ctx.handle('rh:bundle', async (b, ids, engine) => {
    const r = await dialog.showOpenDialog(ctx.window(), { title: '엔진 묶음을 내보낼 빈 폴더', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled) return { cancelled: true };
    return core('compose').engineBundle(box(b), Array.isArray(ids) ? ids.map(String) : [], { engine: String(engine), target: r.filePaths[0] });
  });
}

module.exports = { register };
