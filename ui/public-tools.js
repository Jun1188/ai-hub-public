'use strict';
(() => {
  const byId = id => document.getElementById('lite-'+id);
  const home = byId('home');
  document.getElementById('tab-dashboard').prepend(home);
  const actions = [...home.querySelectorAll('[aria-controls]')];
  for (const button of actions) button.onclick = () => {
    const open = button.getAttribute('aria-expanded') !== 'true';
    for (const item of actions) {
      const selected = item === button && open;
      item.setAttribute('aria-expanded', String(selected));
      document.getElementById(item.getAttribute('aria-controls')).hidden = !selected;
    }
  };
  for (const button of home.querySelectorAll('[data-go]')) {
    button.onclick = () => hubGo(button.dataset.go);
  }
  function bind(name, output, run) {
    const button = byId(name);
    const result = byId(output);
    button.onclick = async () => {
      button.disabled = true;
      result.textContent = '처리 중…';
      try { result.textContent = await run(); }
      catch (error) { result.textContent = '입력을 확인하세요. ' + error.message; }
      finally { button.disabled = false; }
    };
  }
  const portfolio = save => call(window.hub.portfolio, byId('name').value, byId('block').value, save);
  const frame = byId('preview');
  byId('web').oninput = () => {
    frame.hidden = true;
    byId('web-result').textContent = '';
  };
  bind('render','web-result',async () => {
    frame.srcdoc = await portfolio(false);
    frame.hidden = false;
    return '첫 페이지 미리보기입니다. 저장한 사이트에서 링크와 애니메이션이 작동합니다.';
  });
  bind('save','web-result',async () => {
    const dir = await portfolio(true);
    return dir ? '저장 완료 · ' + dir + ' 폴더의 index.html을 여세요.' : '저장을 취소했습니다.';
  });
  bind('analyze','frame-result',async () => {
    let rows;
    try { rows = JSON.parse(byId('rows').value); }
    catch { throw Error('JSON 배열의 괄호와 쉼표를 확인하세요.'); }
    const {finishUs,chain} = await call(window.hub.schedule,{rows});
    const end = Math.max(...rows.map(r => r[1]));
    return '측정 종료 '+end+' µs  ·  이론상 가장 이른 종료 '+finishUs+' µs  ·  완료 시점을 결정한 행 '+chain.join(' → ');
  });
  bind('read','csv-result',async () => {
    const data = await call(window.hub.eventsCsv,byId('csv').value,Number(byId('pid').value));
    return '이벤트 '+data.count+'개  ·  스레드 '+data.threads+'개  ·  읽기 '+data.reads+'회 ('+data.readBytes+' B)  ·  쓰기 '+data.writes+'회 ('+data.writeBytes+' B)';
  });
  for (const id of ['csv','pid','rows']) byId(id).oninput = () => {
    byId(id === 'rows' ? 'frame-result' : 'csv-result').textContent = '';
  };
})();
