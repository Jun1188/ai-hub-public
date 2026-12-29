/* HubWebKit: 오프라인 정적 포트폴리오와 덧붙이는 섹션 조각. 문자열만 만드는 순수 함수 모음. */
(function (root, factory) {
  'use strict';
  const kit = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = kit;
  else root.HubWebKit = kit;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MARKER = '<!--hub:sections-->';
  const DEFAULT_NAME = '여백의 지형';
  const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  const range = (count, fn) => Array.from({ length: count }, (_, i) => fn(i));
  const escapeHtml = (text) => text.replace(/[&<>"']/g, (ch) => ENTITIES[ch]);

  function cleanName(name) {
    const text = (typeof name === 'string' ? name : '')
      .normalize('NFC')
      .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ')
      .replace(/[\u202a-\u202e\u2066-\u2069]|[\ud800-\udfff]/gu, '')
      .replace(/\s+/g, ' ').trim();
    return Array.from(text).slice(0, 40).join('').trim() || DEFAULT_NAME;
  }

  /* ---------- 콘텐츠 ---------- */

  const SCENES = [['prologue', '서막'], ['constellation', '별자리'], ['works', '작업'],
    ['chronicle', '연표'], ['crosscut', '단면'], ['contact', '연락']];

  const EXPERIENCES = [
    { id: 'stage', years: '2013–2016', name: '무대미술', at: [110, 90], dy: -22,
      note: '소극장 무대팀에서 암전의 길이를 쟀다. 관객은 어두울 때 가장 잘 듣는다는 것을 배웠다.',
      works: { loom: '암전을 전시의 첫 방으로', moss: '막이 오르는 속도로 걷게 하기' } },
    { id: 'museum', years: '2016–2019', name: '박물관', at: [70, 250], dy: -22,
      note: '시립 박물관 전시과에서 진열장 308개의 높이를 어린이 눈높이부터 다시 맞췄다.',
      works: { moss: '살아 있는 유물의 습도', atlas: '종이를 눕혀 보이는 낮은 진열' } },
    { id: 'field', years: '2019–2021', name: '섬 기록단', at: [150, 400], dy: -22,
      note: '섬 열한 곳에서 집과 배와 말을 받아 적었다. 그 뒤로는 도면보다 구술을 먼저 모은다.',
      works: { tide: '물때로 하루를 나누는 법', atlas: '항로를 기억하는 손짓' } },
    { id: 'studio', years: '2021–현재', name: '독립 작업실', at: [290, 500], dy: 36,
      note: '골목 안쪽 2층에서 빛, 소리, 동선을 한 장의 도면에 겹쳐 그린다.',
      works: { tide: '조명과 물소리를 한 시간표에', atlas: '접었다 펴는 벽 구조' } },
  ];

  const PROJECTS = [
    { id: 'atlas', year: '2024', title: '접힌 지도', place: '옛 세관 창고', area: '620㎡', days: '74일', at: [470, 350],
      lead: '사라진 항로 스물일곱 개를, 접힌 종이처럼 꺾인 벽을 따라 걷는 전시.',
      alt: '지그재그로 접힌 지도 위를 항로 하나가 가로지르는 선 그림',
      idea: '항해사들은 지도를 펼쳐 두지 않았다. 지금 필요한 면만 보이게 접어 주머니에 넣었다. 전시장도 그렇게 접었다. 한 번에 한 면만 보이고, 모퉁이를 돌면 다음 바다가 열린다.',
      route: '벽 열네 장을 120도로 꺾어 이어 붙였다. 출구가 입구 바로 옆에 있어서, 마지막 모퉁이를 돌면 처음 본 지도의 뒷면을 만난다.' },
    { id: 'tide', year: '2022', title: '물때표', place: '바닷가 마을회관', area: '180㎡', days: '30일', at: [420, 460],
      lead: '하루 두 번, 바다가 들고 나는 시각에 맞춰 어두워지고 밝아지는 방.',
      alt: '아래로 갈수록 크게 일렁이는 물결선 가운데 한 줄이 밝게 빛나는 그림',
      idea: '섬에서는 약속을 시계가 아니라 물때로 잡았다. 그래서 개관 시간도 날마다 달라졌다. 매표소에는 시계 대신 그날의 물때표를 걸었다.',
      route: '만조에는 가운데 길이 잠긴 듯 어두워져 벽을 따라 돌아야 한다. 간조가 되면 바닥 조명이 켜지고 방을 가로지르는 길이 드러난다.' },
    { id: 'loom', year: '2020', title: '밤의 베틀', place: '지하 직조 공방', area: '240㎡', days: '52일', at: [330, 70],
      lead: '직조 장인 세 사람의 손 대신, 북이 오가는 소리로 길을 안내한 전시.',
      alt: '날실과 씨실이 마름모무늬로 엇갈리고 밝은 실 한 가닥이 지나가는 그림',
      idea: '공방을 처음 찾은 밤, 불이 꺼진 뒤에도 베틀 소리로 누가 짜고 있는지 알 수 있었다. 그 구별을 관객에게도 건네고 싶었다.',
      route: '첫 방은 90초 동안 완전히 어둡다. 이어지는 세 방은 서로 다른 박자로 울리고, 관객은 마음에 남은 소리를 따라 순서를 정한다.' },
    { id: 'moss', year: '2018', title: '이끼의 속도', place: '식물원 온실', area: '410㎡', days: '120일', at: [400, 210],
      lead: '열두 걸음을 걷는 데 십 분이 걸리도록 설계한 온실 전시.',
      alt: '중심에서 나선으로 번져 나가는 이끼 포자 모양의 선 그림',
      idea: '이끼는 한 해에 몇 밀리미터를 자란다. 빨리 지나가면 초록색 바닥이고, 멈추면 숲이다. 설명문을 줄이고 멈출 이유를 늘렸다.',
      route: '디딤돌 간격을 보통 걸음의 절반으로 놓았다. 돌마다 높이가 달라서 발밑을 보게 되고, 발밑에 전시가 있다.' },
  ];

  const YEARS = [
    ['2013', '소극장 무대팀에 들어가다. 첫 일은 암전 중에 의자 옮기기.'],
    ['2016', '시립 박물관 전시과로 옮기다. 진열장 높이 기준을 다시 쓰다.'],
    ['2018', '온실에서 첫 단독 설계를 맡다.', 'moss'],
    ['2019', '섬 기록단에 합류해 열한 개 섬을 걷다.'],
    ['2020', '소리만으로 안내하는 전시를 열다.', 'loom'],
    ['2021', '골목 안쪽 2층에 작업실을 얻다.'],
    ['2022', '바다의 시간표로 문을 여닫다.', 'tide'],
    ['2024', '벽을 접어 항로를 만들다.', 'atlas'],
  ];

  const STEPS = [
    ['들어서기', '처음 여섯 걸음은 설명 없이 비워 둔다. 눈이 어둠에 익을 시간이다.', '바깥과의 밝기 차이, 문이 닫히는 소리, 첫 글자까지의 거리'],
    ['멈추기', '가장 높은 천장 아래에 가장 작은 물건을 둔다.', '세 사람이 나란히 설 폭, 휠체어가 도는 반지름, 그림자의 방향'],
    ['돌아보기', '지나온 방이 다르게 보이는 창을 하나 낸다.', '시선이 만나는 높이, 되돌아가는 사람과 부딪치지 않는 여유'],
    ['나가기', '마지막 방은 밝고 넓다. 남은 말은 관객의 몫이다.', '앉을 자리의 수, 바깥 풍경, 전시가 끝났음을 알리는 바닥의 변화'],
  ];

  /* ---------- 그림: 모두 계산으로 그린다 ---------- */

  const num = (v) => String(Math.round(v * 10) / 10);
  const line = (points) => 'M' + points.map((p) => num(p[0]) + ' ' + num(p[1])).join('L');
  const stroke = (d, cls) => `<path${cls ? ` class="${cls}"` : ''} d="${d}"/>`;

  function loop(points) {
    const mid = (a, b) => num((a[0] + b[0]) / 2) + ' ' + num((a[1] + b[1]) / 2);
    return 'M' + mid(points[points.length - 1], points[0]) + points.map((p, i) =>
      'Q' + num(p[0]) + ' ' + num(p[1]) + ' ' + mid(p, points[(i + 1) % points.length])).join('') + 'Z';
  }

  /* 제목이 등고선의 위상을 정하므로 이름마다 다른 지형이 나온다. */
  function terrain(title) {
    const seed = Array.from(title).reduce((h, ch) => (h * 31 + ch.codePointAt(0)) % 9973, 7);
    const turn = seed / 9973 * Math.PI * 2;
    return range(26, (i) => {
      const r = 40 + i * 13;
      return stroke(loop(range(40, (k) => {
        const a = k / 40 * Math.PI * 2;
        const wave = 1 + 0.16 * Math.sin(2 * a + turn + i * 0.03)
          + 0.08 * Math.sin(3 * a - turn * 2 + i * 0.05) + 0.04 * Math.sin(5 * a + turn * 3 - i * 0.08);
        return [520 - i * 2.7 + Math.cos(a) * r * wave, 380 + i * 3.4 + Math.sin(a) * r * wave];
      })), i % 5 === 4 ? 'major' : '');
    }).join('');
  }

  const heroArt = (title) => `<svg class="terrain" viewBox="0 0 900 900" role="img" aria-label="등고선으로 그린 산세 위에 연둣빛 달이 뜨고, 점선 길이 달까지 이어지는 그림">
<defs><g id="terrain-lines">${terrain(title)}</g><clipPath id="moon-clip"><circle cx="640" cy="270" r="150"/></clipPath></defs>
<use class="ink-pale" href="#terrain-lines"/>
<circle class="moon" cx="640" cy="270" r="150"/>
<g clip-path="url(#moon-clip)"><use class="ink-deep" href="#terrain-lines"/></g>
<path class="route" d="M60 820C210 760 190 610 330 590S470 700 590 610 560 420 640 270"/>
${[[60, 820], [330, 590], [590, 610], [640, 270]].map(([x, y]) => `<circle class="stop" cx="${x}" cy="${y}" r="8"/>`).join('')}
</svg>`;

  const MOTIFS = {
    atlas: () => range(20, (j) => stroke(line(range(9, (i) =>
      [i * 80, 50 + j * 16 + (i % 2 ? 18 : -18) + Math.sin(i * 1.3 + j * 0.2) * 9])))).join('')
      + stroke(range(7, (i) => `M${(i + 1) * 80} ${i % 2 ? 4 : 40}V${i % 2 ? 360 : 396}`).join(''))
      + stroke(line([[40, 330], [160, 250], [240, 268], [400, 120], [480, 150], [600, 60]]), 'hot'),
    tide: () => range(24, (j) => stroke(line(range(41, (i) =>
      [i * 16, 40 + j * 14 + Math.sin(i * 0.31 + j * 0.22) * (3 + j * 0.7) * Math.cos(i * 0.07 - 0.6)])),
    j === 9 ? 'hot' : '')).join(''),
    loom: () => stroke(range(25, (j) => range(40, (i) => {
      const x = 2 + i * 16;
      const y = 12 + j * 15;
      return (Math.abs(i % 20 - 10) + Math.abs(j % 20 - 10)) % 4 < 2 ? `M${x} ${y}h13` : `M${x + 6} ${y - 6}v12`;
    }).join('')).join('')) + stroke('M2 207H638', 'hot'),
    moss: () => stroke(range(420, (n) => {
      const a = n * 2.39996;
      const r = 9 * Math.sqrt(n);
      const len = 4 + n % 7;
      return `M${num(320 + Math.cos(a) * r * 1.6)} ${num(200 + Math.sin(a) * r)}l${num(Math.cos(a) * len)} ${num(Math.sin(a) * len)}`;
    }).join('')) + '<circle class="hot" cx="320" cy="200" r="26"/>',
  };

  const motif = (id, alt) =>
    `<svg class="motif" viewBox="0 0 640 400" ${alt ? `role="img" aria-label="${alt}"` : 'aria-hidden="true"'}>${MOTIFS[id]()}</svg>`;

  function starMap() {
    const spot = Object.fromEntries(PROJECTS.map((p) => [p.id, p.at]));
    const edges = EXPERIENCES.map((e) => Object.keys(e.works).map((id) =>
      `<path data-from="${e.id}" data-to="${id}" d="${line([e.at, spot[id]])}"/>`).join('')).join('');
    const dust = range(70, (n) =>
      `<circle cx="${num(n * 0.618 % 1 * 600)}" cy="${num(n * 0.7549 % 1 * 560)}" r="${num(0.6 + n % 4 * 0.4)}"/>`).join('');
    const rings = EXPERIENCES.map(({ id, name, at: [x, y], dy }) =>
      `<a href="#exp-${id}" data-star="${id}"><circle class="hit" cx="${x}" cy="${y}" r="26"/><circle class="ring" cx="${x}" cy="${y}" r="9"/><text x="${x}" y="${y + dy}" text-anchor="middle">${name}</text></a>`).join('\n');
    const sparks = PROJECTS.map(({ id, title, at: [x, y] }) =>
      `<a href="#work-${id}" data-star="${id}"><circle class="hit" cx="${x}" cy="${y}" r="26"/><path class="spark" d="M${x} ${y - 15}Q${x} ${y} ${x + 15} ${y}Q${x} ${y} ${x} ${y + 15}Q${x} ${y} ${x - 15} ${y}Q${x} ${y} ${x} ${y - 15}Z"/><text x="${x + 20}" y="${y + 6}">${title}</text></a>`).join('\n');
    return `<svg class="stars" viewBox="0 0 600 560" role="group" aria-label="경험과 전시를 잇는 별자리">
<g class="far">${dust}</g>
${edges}
${rings}
${sparks}
</svg>`;
  }

  function sectionDrawing() {
    const rooms = [[140, 150], [385, 90], [620, 190], [850, 60]];
    const people = [96, 360, 412, 640, 800, 880, 905].map((x, i) => {
      const top = i === 2 ? 296 : 274;
      return `<circle cx="${x}" cy="${top}" r="7"/><path d="M${x - 9} 344L${x - 7} ${top + 18}Q${x} ${top + 8} ${x + 7} ${top + 18}L${x + 9} 344Z"/>`;
    }).join('');
    return `<svg class="cut" viewBox="0 0 1000 410" role="img" aria-label="천장 높이가 다른 방 네 개를 관객이 지나가는 전시장 단면도">
<g class="cones">${rooms.map(([x, y]) => `<path d="M${x} ${y}L${x - 62} 344H${x + 62}Z"/>`).join('')}</g>
<path class="wall" d="M30 344V150H250V90H520V190H720V60H970V344M250 150V230M520 190V240M720 190V230M14 344H986"/>
<path class="hair" d="${range(60, (i) => `M${30 + i * 16} 346l-9 13`).join('')}${range(41, (i) => `M${40 + i * 23} 380v${i % 5 ? 7 : 16}`).join('')}M40 380H960"/>
<g class="people">${people}</g>
${rooms.map(([x, y], i) => `<text x="${x}" y="${y - 14}" text-anchor="middle">${i + 1}</text>`).join('')}
</svg>`;
  }

  /* ---------- 페이지 ---------- */

  function page({ title, name, description, up, body }) {
    const base = up ? '../' : '';
    const home = up ? '../index.html' : '';
    return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="stylesheet" href="${base}style.css">
<script src="${base}app.js" defer></script>
</head>
<body>
<a class="skip" href="#content">본문으로 건너뛰기</a>
<header class="masthead">
<a class="brand" href="${home}#prologue">${name}</a>
<nav class="scene-nav" aria-label="장면"><ol>
${SCENES.map(([id, label]) => `<li><a href="${home}#${id}">${label}</a></li>`).join('\n')}
</ol></nav>
<button class="motion" type="button" data-motion-toggle hidden>움직임 멈추기</button>
</header>
${body}
<footer class="colophon">
<p>${name}</p>
<p>이 기록에 나오는 인물, 기관, 전시는 모두 지어낸 것입니다.</p>
${up ? '' : '<p class="keys" data-js-only hidden>왼쪽·오른쪽 화살표 키로 장면을 넘길 수 있습니다.</p>'}
</footer>
</body>
</html>
`;
  }

  function scene(id, cls, body) {
    const next = SCENES[(SCENES.findIndex(([key]) => key === id) + 1) % SCENES.length];
    return `<section id="${id}" class="scene ${cls}" data-scene aria-labelledby="${id}-title">
${body}
<a class="next" href="#${next[0]}">다음 장면, <b>${next[1]}</b></a>
</section>`;
  }

  const heading = (id, text) => `<h2 id="${id}-title" tabindex="-1">${text}</h2>`;

  function indexPage(title) {
    const name = escapeHtml(title);
    const titleOf = Object.fromEntries(PROJECTS.map((p) => [p.id, p.title]));
    const body = `<main id="content" tabindex="-1">
${scene('prologue', 'prologue', `<canvas class="dust" data-dust aria-hidden="true"></canvas>
${heroArt(title)}
<p class="byline">전시 디자이너 예시 작가, 2013년부터의 기록</p>
<h1 id="prologue-title" tabindex="-1"${Array.from(title).length > 10 ? ' class="long"' : ''}>${name}</h1>
<p class="lead">벽을 세우기 전에 사람이 걸을 길부터 그립니다. 빈 방의 경사, 빛이 드는 시간, 발소리가 돌아오는 거리를 먼저 잽니다.</p>`)}
${scene('constellation', 'constellation', `${heading('constellation', '배운 것과 만든 것 사이')}
<p class="lead">빈 원은 지나온 일, 뾰족한 별은 그 일이 남긴 전시입니다. 하나를 고르면 이어진 기록으로 갑니다.</p>
<div class="sky" data-sky>
<div class="sky-map">${starMap()}</div>
<ol class="ties">
${EXPERIENCES.map((e) => `<li id="exp-${e.id}" data-star="${e.id}" tabindex="-1">
<h3>${e.name} <small>${e.years}</small></h3>
<p>${e.note}</p>
<ul>${Object.entries(e.works).map(([id, why]) => `<li><a href="#work-${id}">${titleOf[id]}</a> ${why}</li>`).join('')}</ul>
</li>`).join('\n')}
</ol>
</div>`)}
${scene('works', 'works', `${heading('works', '네 번의 전시')}
<ol class="reel">
${PROJECTS.map((p) => `<li id="work-${p.id}" tabindex="-1">
<h3><a href="projects/${p.id}.html">${motif(p.id)}<span>${p.title}</span></a></h3>
<p class="meta">${p.year}, ${p.place}</p>
<p>${p.lead}</p>
</li>`).join('\n')}
</ol>`)}
${scene('chronicle', 'chronicle', `${heading('chronicle', '걸어온 순서')}
<ol class="years">
${YEARS.map(([year, text, ref]) => `<li><time datetime="${year}">${year}</time><p>${text}${ref ? ` <a href="#work-${ref}">${titleOf[ref]}</a>` : ''}</p></li>`).join('\n')}
</ol>`)}
${scene('crosscut', 'crosscut paper', `${heading('crosscut', '전시장을 세로로 자르면')}
${sectionDrawing()}
<ol class="steps">
${STEPS.map(([label, text, check]) => `<li><h3>${label}</h3><p>${text}</p><details><summary>현장에서 재는 것</summary><p>${check}</p></details></li>`).join('\n')}
</ol>`)}
${scene('contact', 'contact', `${heading('contact', '빈 방의 치수를 알려 주세요')}
<div class="letter"><p>천장 높이와 창의 방향, 문을 열고 싶은 계절이면 첫 이야기를 시작할 수 있습니다. 도면이 없다면 방을 한 바퀴 걸으며 센 걸음 수도 좋습니다.</p>
<p class="address">연락처를 입력하세요</p></div>`)}
${MARKER}
</main>`;
    return page({ title: name, name, up: false, body,
      description: '전시 디자이너 예시 작가의 경험과 네 번의 전시를 별자리로 엮은 포트폴리오' });
  }

  function projectPage(project, index, title) {
    const before = PROJECTS[(index + PROJECTS.length - 1) % PROJECTS.length];
    const after = PROJECTS[(index + 1) % PROJECTS.length];
    const roots = EXPERIENCES.filter((e) => e.works[project.id]);
    const name = escapeHtml(title);
    const body = `<main id="content" class="detail" tabindex="-1">
<nav class="crumbs" aria-label="현재 위치"><a href="../index.html#works">작업</a> / <span aria-current="page">${project.title}</span></nav>
<h1>${project.title}</h1>
<p class="lead">${project.lead}</p>
<figure class="plate">${motif(project.id, project.alt)}<canvas class="dust" data-dust aria-hidden="true"></canvas></figure>
<nav class="local" aria-label="이 페이지"><a href="#idea">착상</a><a href="#route">동선</a><a href="#record">기록</a></nav>
<section id="idea" class="chapter" tabindex="-1"><h2>착상</h2><p>${project.idea}</p></section>
<section id="route" class="chapter" tabindex="-1"><h2>동선</h2><p>${project.route}</p></section>
<section id="record" class="chapter" tabindex="-1"><h2>기록</h2><dl>
<div><dt>연도</dt><dd>${project.year}</dd></div>
<div><dt>장소</dt><dd>${project.place}</dd></div>
<div><dt>면적</dt><dd>${project.area}</dd></div>
<div><dt>기간</dt><dd>${project.days}</dd></div>
<div><dt>이어진 경험</dt><dd>${roots.map((e) => `<a href="../index.html#exp-${e.id}">${e.name}</a>`).join(', ')}</dd></div>
</dl></section>
<nav class="turn" aria-label="다른 전시"><a rel="prev" href="${before.id}.html">이전, ${before.title}</a><a rel="next" href="${after.id}.html">다음, ${after.title}</a></nav>
</main>`;
    return page({ title: `${project.title} | ${name}`, name, description: project.lead, up: true, body });
  }

  const STYLE = `:root{
  --ground:#17163a; --deep:#0f0e28; --ink:#ece9dc; --haze:#aeadd0; --accent:#d8de58; --rule:#ffffff2b;
  --display:"Nanum Myeongjo","Noto Serif KR","Noto Serif CJK KR",AppleMyungjo,Batang,serif;
  --text:Pretendard,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR","Noto Sans CJK KR",system-ui,sans-serif;
  --gutter:clamp(1.25rem,5vw,5rem); --title:clamp(3rem,10vw,8.5rem);
  color-scheme:dark;
}
*{box-sizing:border-box}
html{background:var(--ground);-webkit-text-size-adjust:100%}
body{margin:0;color:var(--ink);font:400 1.0625rem/1.8 var(--text);word-break:keep-all;overflow-wrap:anywhere}
h1,h2,h3,p,ol,ul,dl,dd,figure{margin:0;padding:0}
h1,h2,h3{font-family:var(--display);font-weight:500;line-height:1.2;letter-spacing:-.04em}
ol,ul{list-style:none}
a{color:inherit;text-decoration-color:var(--accent);text-underline-offset:.3em}
a:hover{color:var(--accent)}
[hidden]{display:none!important}
[id]{scroll-margin-top:7rem}
:focus-visible{outline:2px solid var(--accent);outline-offset:4px}
[tabindex="-1"]:focus{outline:0}
.skip{position:absolute;z-index:3;left:1rem;top:-6rem;padding:.7rem 1rem;background:var(--accent);color:var(--deep)}
.skip:focus{top:1rem;color:var(--deep)}

.masthead{position:sticky;z-index:2;top:0;display:flex;flex-wrap:wrap;align-items:center;gap:0 2rem;padding:.5rem var(--gutter);background:var(--ground);border-bottom:1px solid var(--rule)}
.brand{flex:1 1 8rem;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-family:var(--display);text-decoration:none}
.scene-nav ol{display:flex;gap:clamp(.6rem,2vw,1.8rem)}
.scene-nav a{display:block;padding:.55rem 0;color:var(--haze);font-size:.95rem;text-decoration:none}
.scene-nav a[aria-current]{color:var(--ink);box-shadow:inset 0 -2px var(--accent)}
.motion{min-height:2.5rem;padding:0 1rem;border:1px solid var(--haze);border-radius:99px;background:none;color:inherit;font:inherit;font-size:.85rem;cursor:pointer}

.scene{position:relative;min-height:calc(100svh - 4rem);padding:clamp(4rem,9vw,8rem) var(--gutter)}
.scene>h2{max-width:11em;font-size:clamp(2.2rem,6vw,5rem)}
.lead{max-width:31em;margin-top:1.5rem;font-size:1.12rem}
.next{display:inline-block;margin-top:clamp(3rem,7vw,6rem);padding:.5rem 0;color:var(--haze)}
.next b{color:var(--ink);font-weight:500}
.dust{position:absolute;z-index:-1;inset:0;width:100%;height:100%;pointer-events:none}

.prologue{display:grid;align-content:end;justify-items:start;overflow:hidden;isolation:isolate}
.prologue h1{max-width:8em;font-size:var(--title)}
.prologue h1.long{max-width:13em;font-size:clamp(2.2rem,6vw,5rem)}
.prologue .lead,.prologue .next{margin-left:clamp(0rem,16vw,16rem)}
.byline{margin-bottom:1rem;color:var(--accent)}
.terrain{position:absolute;z-index:-1;top:-4vw;right:-7vw;width:min(74vw,62rem);height:auto;fill:none}
.terrain .major{stroke-width:2.4}
.ink-pale{stroke:var(--haze);opacity:.42}
.ink-deep{stroke:var(--deep)}
.moon{fill:var(--accent)}
.route{stroke:var(--ink);stroke-width:3;stroke-dasharray:4 12;stroke-linecap:round}
.stop{fill:var(--ground);stroke:var(--ink);stroke-width:3}

.sky{display:grid;grid-template-columns:minmax(0,7fr) minmax(0,4fr);gap:3rem clamp(2rem,7vw,7rem);margin-top:3rem}
.sky-map{position:sticky;top:6rem;align-self:start}
.stars{display:block;width:100%;height:auto;max-height:calc(100svh - 8rem)}
.stars path[data-from]{stroke:var(--haze);opacity:.5;transition:opacity .25s}
.stars path.lit[data-from]{stroke:var(--accent);stroke-width:2.5;opacity:1}
.stars a{fill:var(--ink)}
.stars text{font:19px var(--text)}
.far{fill:var(--haze);opacity:.5}
.hit{fill:transparent}
.ring{fill:var(--ground);stroke:var(--ink);stroke-width:2}
.spark{fill:var(--accent)}
.ties>li{padding:1.5rem 0 2rem;border-top:1px solid var(--rule)}
.ties>li:focus,.ties>li:target{border-top-color:var(--accent)}
.ties h3{font-size:1.7rem}
.ties small{margin-left:.5rem;color:var(--haze);font:400 .9rem var(--text);letter-spacing:0}
.ties ul{margin-top:.8rem;color:var(--haze)}
.ties ul a{margin-right:.4rem;color:var(--ink)}

.reel{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));row-gap:clamp(4rem,9vw,9rem);margin-top:4rem}
.reel>li{grid-column:1/9}
.reel>li:nth-child(4n+2){grid-column:7/13}
.reel>li:nth-child(4n+3){grid-column:2/7}
.reel>li:nth-child(4n){grid-column:5/13}
.reel h3{font-size:clamp(2rem,4.5vw,3.8rem)}
.reel h3 a{display:block;text-decoration:none}
.reel h3 span{display:block;margin-top:1.2rem}
.reel>li:focus .motif,.reel>li:target .motif,.reel a:hover .motif{stroke:var(--ink)}
.motif{display:block;width:100%;height:auto;background:var(--deep);fill:none;stroke:var(--haze);stroke-width:1.2;stroke-linecap:round;transition:stroke .25s}
.motif .hot{stroke:var(--accent);stroke-width:3.5}
.meta{color:var(--accent)}

.years{margin-top:4rem}
.years li{display:grid;grid-template-columns:minmax(5.5rem,14vw) minmax(0,1fr);gap:1.5rem;align-items:baseline;padding:1.3rem 0;border-top:1px solid var(--rule)}
.years li:nth-child(3n+2){margin-left:18%}
.years li:nth-child(3n){margin-left:7%}
.years time{font:500 clamp(1.8rem,4.5vw,3.8rem)/1 var(--display);letter-spacing:-.04em}

.paper{--ground:#ece9dc;--ink:#1b1a40;--haze:#55547a;--accent:#59600f;--rule:#1b1a4038;background:var(--ground);color:var(--ink)}
.cut{display:block;width:100%;height:auto;margin-top:3rem;fill:none;stroke:var(--ink)}
.cut .cones{fill:#cbd33f;stroke:none;opacity:.6}
.cut .wall{stroke-width:4}
.cut .people{fill:var(--ink);stroke:none}
.cut text{fill:var(--ink);stroke:none;font:26px var(--display)}
.steps{display:grid;grid-template-columns:220fr 270fr 200fr 250fr;gap:2rem;margin:2rem 3% 0}
.steps h3{margin-bottom:.6rem;font-size:1.6rem}
details{margin-top:1rem;color:var(--haze)}
summary{padding:.4rem 0;cursor:pointer}

.contact{display:grid;align-content:end;justify-items:end}
.contact>h2{justify-self:start;max-width:7em;font-size:var(--title)}
.letter{width:min(100%,27rem);margin-top:3rem}
.address{margin-top:1.5rem;color:var(--accent);font-size:1.3rem}
.colophon{display:flex;flex-wrap:wrap;gap:.5rem 3rem;padding:2rem var(--gutter) 3rem;border-top:1px solid var(--rule);color:var(--haze);font-size:.9rem}

.detail{padding:clamp(2rem,4vw,4rem) var(--gutter) 5rem}
.detail h1{margin-top:clamp(3rem,9vw,8rem);font-size:var(--title)}
.detail .lead{margin-left:clamp(0rem,16vw,16rem)}
.crumbs{color:var(--haze)}
.plate{position:relative;margin:4rem calc(var(--gutter)*-1) 0 12%}
.plate .dust{z-index:1}
.local,.turn{display:flex;flex-wrap:wrap;gap:.5rem 2rem;margin-top:2rem}
.local a,.turn a{padding:.5rem 0}
.chapter{display:grid;grid-template-columns:minmax(0,4fr) minmax(0,7fr);gap:1rem 3rem;padding-top:clamp(3rem,7vw,6rem)}
.chapter h2{font-size:clamp(1.8rem,3.5vw,3rem)}
.chapter>p{max-width:34em}
.chapter dl div{display:grid;grid-template-columns:7rem minmax(0,1fr);padding:.7rem 0;border-top:1px solid var(--rule)}
.chapter dt{color:var(--haze)}
.turn{justify-content:space-between;margin-top:6rem}

html[data-motion="on"] .route{animation:walk 5s linear infinite}
html[data-motion="on"] .scene{animation:arrive .5s ease-out}
@keyframes walk{to{stroke-dashoffset:-64}}
@keyframes arrive{from{opacity:0}}
@media (max-width:800px){
  .scene-nav{order:3;flex-basis:100%}
  .prologue{padding-top:72vw}
  .terrain{top:0;right:-22vw;width:135vw}
  .prologue .lead,.prologue .next,.detail .lead{margin-left:0}
  .sky,.chapter,.steps{grid-template-columns:minmax(0,1fr)}
  .sky-map{position:static}
  .stars text{font-size:23px}
  .reel>li:nth-child(n){grid-column:1/-1}
  .reel>li:nth-child(even){margin-left:14%}
  .years li:nth-child(n){margin-left:0}
  .cut text{font-size:46px}
  .steps{margin-inline:0}
  .steps li{padding-top:1rem;border-top:1px solid var(--rule)}
  .keys{display:none}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
`;

  /* 생성물용 스크립트. 역따옴표와 역슬래시를 쓰지 않는다. */
  const APP = `(function () {
  'use strict';
  var root = document.documentElement;
  var scenes = Array.from(document.querySelectorAll('[data-scene]'));
  var current = null;

  function targetOf(hash) {
    var id = hash.slice(1);
    try { id = decodeURIComponent(id); } catch (error) { /* 깨진 주소는 글자 그대로 찾는다 */ }
    return id ? document.getElementById(id) : null;
  }

  function show(first) {
    var target = targetOf(location.hash);
    var scene = target && target.closest('[data-scene]');
    /* 장면 밖의 앵커(덧붙인 섹션 등)는 브라우저 기본 이동에 맡긴다 */
    if (!scene && !first && location.hash) return;
    scene = scene || scenes[0];
    current = scene;
    scenes.forEach(function (item) { item.hidden = item !== scene; });
    document.querySelectorAll('.scene-nav a').forEach(function (link) {
      if (link.hash === '#' + scene.id) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });
    if (first && !target) return;
    var spot = target && target !== scene ? target : scene.querySelector('h1, h2');
    if (spot) spot.focus({ preventScroll: true });
    (target || scene).scrollIntoView();
  }

  if (scenes.length) {
    document.querySelectorAll('[data-js-only]').forEach(function (item) { item.hidden = false; });
    show(true);
    window.addEventListener('hashchange', function () { show(false); });
    document.addEventListener('keydown', function (event) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.target.closest('input, textarea, select, [contenteditable]')) return;
      var step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      var next = scenes[scenes.indexOf(current) + step];
      if (!step || !next) return;
      event.preventDefault();
      location.hash = '#' + next.id;
    });
  }

  var sky = document.querySelector('[data-sky]');
  if (sky) {
    var light = function (event) {
      var star = event.target.closest('[data-star]');
      var key = star ? star.getAttribute('data-star') : '';
      sky.querySelectorAll('[data-from]').forEach(function (edge) {
        edge.classList.toggle('lit', edge.getAttribute('data-from') === key || edge.getAttribute('data-to') === key);
      });
    };
    sky.addEventListener('pointerover', light);
    sky.addEventListener('focusin', light);
  }

  var canvas = document.querySelector('canvas[data-dust]');
  var button = document.querySelector('[data-motion-toggle]');
  var pen = canvas && canvas.getContext('2d');
  if (!pen || !button) return;

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  var moving = !reduced.matches;
  var frame = 0, last = 0, elapsed = 0;
  try { if (localStorage.getItem('portfolio-motion') === 'off') moving = false; } catch (error) { /* 저장소가 막힌 환경 */ }

  function draw() {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    var scale = Math.min(window.devicePixelRatio || 1, 2);
    var pw = Math.round(w * scale), ph = Math.round(h * scale);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    pen.clearRect(0, 0, w, h);
    pen.fillStyle = '#d8de58';
    for (var i = 1; i <= 64; i += 1) {
      var y = ((i * 0.7549 - elapsed * (0.004 + i % 5 * 0.002)) % 1 + 1) % 1;
      pen.globalAlpha = 0.15 + 0.35 * Math.abs(Math.sin(i + elapsed * 0.4));
      pen.beginPath();
      pen.arc(i * 0.618 % 1 * w + Math.sin(elapsed * 0.2 + i) * 8, y * h, 0.7 + i % 4 * 0.45, 0, Math.PI * 2);
      pen.fill();
    }
  }
  function tick(now) {
    elapsed += Math.max(0, Math.min(now - last, 50)) / 1000;
    last = now;
    draw();
    frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    frame = 0;
    root.setAttribute('data-motion', moving ? 'on' : 'off');
    button.textContent = moving ? '움직임 멈추기' : '움직임 켜기';
    draw();
    if (moving && !document.hidden && canvas.clientWidth) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  button.hidden = false;
  button.addEventListener('click', function () {
    moving = !moving;
    try { localStorage.setItem('portfolio-motion', moving ? 'on' : 'off'); } catch (error) { /* 이번 화면에만 적용 */ }
    sync();
  });
  reduced.addEventListener('change', function () { moving = !reduced.matches; sync(); });
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('hashchange', sync);
  window.addEventListener('resize', function () { if (!frame) sync(); });
  sync();
})();
`;

  function create(name) {
    const title = cleanName(name);
    const files = { 'index.html': indexPage(title), 'style.css': STYLE, 'app.js': APP };
    PROJECTS.forEach((project, i) => { files[`projects/${project.id}.html`] = projectPage(project, i, title); });
    return files;
  }

  /* ---------- 덧붙이는 섹션: § 는 "<uniqueKey>--" 로 바뀐다 ---------- */

  const BLOCK_CSS = `.§root,.§root *{box-sizing:border-box;margin:0;padding:0}
.§root{padding:clamp(4rem,9vw,8rem) clamp(1.25rem,5vw,5rem);background:var(--ground,#17163a);color:var(--ink,#ece9dc);font-family:var(--text,"Malgun Gothic",system-ui,sans-serif);line-height:1.8;word-break:keep-all;overflow-wrap:anywhere}
.§title{font:500 clamp(2rem,5vw,4.2rem)/1.2 var(--display,Batang,serif);letter-spacing:-.04em}
`;

  const BLOCKS = [
    { id: 'feature', label: '프로젝트 조명', description: '큰 선 그림과 글을 어긋나게 놓아 전시 하나를 깊게 소개합니다.' },
    { id: 'timeline', label: '연혁', description: '큰 연도와 짧은 기록을 세로 선으로 잇습니다.' },
    { id: 'quote', label: '인용', description: '큰 문장 옆에 세로쓰기 출처를 세웁니다.' },
    { id: 'palette', label: '색과 재료', description: '쓰인 비율대로 폭이 다른 색 띠와 재료 이름을 보여 줍니다.' },
    { id: 'figures', label: '숫자 기록', description: '전시를 설명하는 숫자 세 개를 계단처럼 배치합니다.' },
    { id: 'credits', label: '크레딧', description: '함께 만든 사람과 역할을 두 단으로 정리하는 마무리 섹션입니다.' },
  ];

  const FRAGMENTS = {
    feature: {
      html: `<svg class="§art" viewBox="0 0 400 320" aria-hidden="true">${range(15, (i) =>
        `<path d="M${10 + i * 12} 310V${120 - i * 5}A${190 - i * 12} ${100 - i * 4} 0 0 1 ${390 - i * 12} ${120 - i * 5}V310"/>`).join('')}</svg>
<div class="§copy">
<h2 id="§title" class="§title">문이 열다섯 번 열리는 방</h2>
<p class="§text">같은 문을 조금씩 줄여 열다섯 겹으로 세웠습니다. 안으로 들어갈수록 목소리가 작아지고, 마지막 문 앞에서는 모두가 속삭입니다.</p>
<p class="§note">합판, 삼베, 낮은 전구빛</p>
</div>`,
      css: `.§root{display:grid;grid-template-columns:minmax(0,7fr) minmax(0,4fr);gap:clamp(2rem,6vw,6rem);align-items:end}
.§art{display:block;width:100%;height:auto;fill:none;stroke:var(--accent,#d8de58);stroke-width:1.4}
.§text{margin-top:1.5rem}
.§note{margin-top:1.5rem;color:var(--haze,#aeadd0)}
@media (max-width:700px){.§root{grid-template-columns:minmax(0,1fr)}}
`,
    },
    timeline: {
      html: `<h2 id="§title" class="§title">한 전시가 서기까지</h2>
<ol class="§list">
<li class="§row"><h3 class="§when">첫째 달</h3><p class="§text">빈 방에 의자 하나를 두고 하루의 빛을 적는다.</p></li>
<li class="§row"><h3 class="§when">셋째 달</h3><p class="§text">종이 모형을 들고 실제 걸음으로 동선을 고친다.</p></li>
<li class="§row"><h3 class="§when">다섯째 달</h3><p class="§text">벽을 세우고, 가장 아끼던 벽 하나를 뺀다.</p></li>
</ol>`,
      css: `.§list{margin:3rem 0 0 clamp(0rem,14vw,14rem);border-left:1px solid var(--haze,#aeadd0);list-style:none}
.§row{display:grid;grid-template-columns:minmax(6rem,12rem) minmax(0,1fr);gap:.5rem 1.5rem;align-items:baseline;padding:1.2rem 0 1.2rem 1.5rem}
.§when{color:var(--accent,#d8de58);font:500 1.6rem/1.3 var(--display,Batang,serif)}
@media (max-width:700px){.§row{grid-template-columns:minmax(0,1fr)}}
`,
    },
    quote: {
      html: `<h2 id="§title" class="§title">방명록에서</h2>
<figure class="§figure">
<blockquote class="§words">나가는 문을 찾다가 처음으로 천장을 올려다봤어요.</blockquote>
<figcaption class="§source">가을 끝에 온 관람객</figcaption>
</figure>`,
      css: `.§root .§title{color:var(--accent,#d8de58);font-size:1.2rem;letter-spacing:0}
.§figure{display:flex;justify-content:space-between;gap:2rem;margin-top:2rem}
.§words{max-width:11em;font:500 clamp(2rem,6.5vw,5.5rem)/1.3 var(--display,Batang,serif);letter-spacing:-.04em}
.§source{flex:none;color:var(--haze,#aeadd0);writing-mode:vertical-rl}
`,
    },
    palette: {
      html: `<h2 id="§title" class="§title">방을 이루는 색</h2>
<ul class="§strip">
<li class="§swatch §night"><h3 class="§name">쪽빛 벽</h3><p class="§code">#2b2a63</p></li>
<li class="§swatch §linen"><h3 class="§name">삼베</h3><p class="§code">#d9cfb4</p></li>
<li class="§swatch §moss"><h3 class="§name">이끼</h3><p class="§code">#8f9a35</p></li>
<li class="§swatch §lamp"><h3 class="§name">등불</h3><p class="§code">#f0b545</p></li>
</ul>`,
      css: `.§strip{display:flex;margin-top:3rem;list-style:none}
.§swatch{display:flex;flex:1 1 0;flex-direction:column;justify-content:flex-end;min-width:0;min-height:20rem;padding:1rem;color:#17163a}
.§name{font:500 1.2rem/1.4 var(--display,Batang,serif)}
.§code{font-size:.85rem}
.§night{flex-grow:5;background:#2b2a63;color:#ece9dc}
.§linen{flex-grow:3;background:#d9cfb4}
.§moss{flex-grow:2;background:#8f9a35}
.§lamp{flex-grow:1.4;background:#f0b545}
@media (max-width:700px){.§strip{flex-direction:column}.§swatch{flex:none;min-height:5rem}.§night{min-height:12rem}.§linen{min-height:8rem}}
`,
    },
    figures: {
      html: `<h2 id="§title" class="§title">세어 본 것들</h2>
<dl class="§list">
<div class="§item"><dt class="§label">되살린 항로</dt><dd class="§value">27</dd></div>
<div class="§item §second"><dt class="§label">꺾어 세운 벽</dt><dd class="§value">14</dd></div>
<div class="§item §third"><dt class="§label">문을 연 날</dt><dd class="§value">74</dd></div>
</dl>`,
      css: `.§list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1.5rem;margin-top:3rem}
.§item{display:flex;flex-direction:column-reverse;justify-content:flex-end}
.§second{padding-top:4rem}
.§third{padding-top:8rem}
.§value{color:var(--accent,#d8de58);font:500 clamp(4rem,15vw,12rem)/1 var(--display,Batang,serif);letter-spacing:-.06em}
@media (max-width:700px){.§list{gap:.8rem}.§second{padding-top:2rem}.§third{padding-top:4rem}}
`,
    },
    credits: {
      html: `<h2 id="§title" class="§title">함께 만든 사람들</h2>
<dl class="§list">
<div class="§item"><dt class="§role">전시 설계</dt><dd class="§who">예시 작가</dd></div>
<div class="§item"><dt class="§role">조명</dt><dd class="§who">노을목 조명실</dd></div>
<div class="§item"><dt class="§role">목공</dt><dd class="§who">두물 목공소</dd></div>
<div class="§item"><dt class="§role">소리 채집</dt><dd class="§who">섬 기록단</dd></div>
</dl>
<p class="§note">벽에 쓴 합판은 다음 전시의 바닥이 됩니다.</p>`,
      css: `.§root{border-top:1px solid var(--haze,#aeadd0)}
.§root .§title{font-size:clamp(1.6rem,3vw,2.4rem)}
.§list{columns:2 16rem;column-gap:4rem;max-width:60rem;margin:2.5rem 0 0 auto}
.§item{display:grid;grid-template-columns:7rem minmax(0,1fr);padding:.5rem 0;break-inside:avoid}
.§role,.§note{color:var(--haze,#aeadd0)}
.§note{margin-top:3rem}
`,
    },
  };

  function fragment(id, uniqueKey) {
    if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(FRAGMENTS, id)) {
      throw new RangeError('알 수 없는 섹션입니다.');
    }
    if (typeof uniqueKey !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]{0,31}$/.test(uniqueKey)) {
      throw new TypeError('uniqueKey는 영문자나 밑줄로 시작하는 1~32자의 영문자, 숫자, 밑줄이어야 합니다.');
    }
    const fillPrefix = (text) => text.split('§').join(`${uniqueKey}--`);
    const html = `<section id="§root" class="§root" data-hub-block="${id}" aria-labelledby="§title">
${FRAGMENTS[id].html}
</section>`;
    return { html: fillPrefix(html), css: fillPrefix(BLOCK_CSS + FRAGMENTS[id].css) };
  }

  return Object.freeze({ create, blocks: Object.freeze(BLOCKS.map((block) => Object.freeze(block))), fragment });
});
