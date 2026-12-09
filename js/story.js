// The opening story: the characters blow away, 小墨 asks for help, 仓颉爷爷 starts the dig.
// Then the child makes an explorer, reads the signs at the gate (the entry test), and arrives in the village.
import { h, $, ui, icon, say, sfx, hush, setBar, applyTheme, me, save, newProfile, ACCENTS, modeNow, districtOf, nextNew, C } from './core.js';
import { exam } from './exam.js';

const MO = 'img/xiaomo.png', MO_SAD = 'img/xiaomo-sad.png', CJ = 'img/cangjie.png';
const BEATS = [
  { img: 'img/village.png', zh: '字村|zì_cūn 里|lǐ ， 到处|dào_chù 都|dōu 是|shì 字|zì ： 灯笼|dēng_long 上|shàng ， 门|mén 上|shàng ， 牌子|pái_zi 上|shàng 。', en: 'In Character Village there were characters everywhere: on lanterns, on gates, on signs.' },
  { img: 'img/village.png', blow: true, zh: '一|yì 天|tiān 夜里|yè_lǐ ， 刮起|guā_qǐ 一|yí 阵|zhèn 怪|guài 风|fēng 。 字|zì 一个|yí_gè 一个|yí_gè 飞走|fēi_zǒu 了|le ！', en: 'One night a strange wind blew. The characters flew away, one by one!' },
  { img: 'img/village-blown.png', who: '小墨', face: MO_SAD, zh: '没有|méi_yǒu 了|le 字|zì ， 村子|cūn_zi 变成|biàn_chéng 了|le 灰色|huī_sè 。 河|hé 不|bù 流|liú 了|le ， 花|huā 不|bù 开|kāi 了|le 。', en: 'Without its characters the village turned grey. The river stopped. The flowers closed.' },
  { img: 'img/village-blown.png', who: '小墨', face: MO, zh: '你好|nǐ_hǎo ！ 我|wǒ 是|shì 小墨|xiǎo_mò ， 字村|zì_cūn 最后|zuì_hòu 一|yì 滴|dī 墨|mò 。 你|nǐ 能|néng 帮帮|bāng_bang 我|wǒ 吗|ma ？', en: 'Hello! I am Xiaomo, the last drop of ink in the village. Can you help me?' },
  { img: 'img/dig.png', who: '仓颉爷爷', face: CJ, zh: '别|bié 怕|pà 。 字|zì 没有|méi_yǒu 走|zǒu 远|yuǎn ， 它们|tā_men 回到|huí_dào 了|le 最|zuì 早|zǎo 的|de 家|jiā ： 骨头|gǔ_tou 上|shàng 、 铜器|tóng_qì 上|shàng 、 石头|shí_tou 上|shàng 。', en: "Don't be afraid. The characters haven't gone far. They went back to their first homes: bones, bronze and stone." },
  { img: 'img/dig.png', who: '仓颉爷爷', face: CJ, zh: '我们|wǒ_men 一起|yì_qǐ 把|bǎ 它们|tā_men 挖|wā 出来|chū_lái ， 读懂|dú_dǒng 它们|tā_men ， 带|dài 它们|tā_men 回家|huí_jiā ！', en: "Let's dig them up together, work out what they say, and bring them home!" },
];
const FLY = ['福', '水', '木', '口', '心', '目', '土'];

function shell() {
  setBar({ hidden: true });
  const el = h('div.story.enter');
  $('#app').replaceChildren(el);
  window.scrollTo(0, 0);
  return el;
}

function title() {
  return new Promise((resolve) => {
    const el = shell();
    el.append(h('img.bg', { src: 'img/village.png', alt: '' }),
      h('div.title', h('b', '字村'), h('div', { style: 'font-size:1.4rem;font-weight:800;letter-spacing:.2em' }, 'CHARACTER VILLAGE'),
        h('button.btn.big', { style: 'background:#fffaf0;color:#2b2a28;margin-top:1.4rem', onclick: () => { sfx('tap'); resolve(); } }, '开始 ', h('small', 'Begin'))));
  });
}

function tell() {
  return new Promise((resolve) => {
    const el = shell();
    const bg = h('img.bg', { src: BEATS[0].img, alt: '' });
    const face = h('div.face', { style: 'left:2.4rem;bottom:14rem' }, h('img', { alt: '' }));
    const caption = h('div.caption');
    const skip = h('button.skip', { onclick: () => { hush(); resolve(); } }, '跳过 Skip');
    el.append(bg, face, skip, caption);
    let n = 0;
    const show = () => {
      el.querySelectorAll('.flying').forEach((f) => f.remove());
      const b = BEATS[n];
      bg.src = b.img;
      face.hidden = !b.who;
      if (b.who) face.querySelector('img').src = b.face;
      const words = ui(b.zh, b.en, { size: '' });
      const text = b.zh.split(' ').map((w) => w.split('|')[0]).join('');
      const back = h('button.btn.ghost.round', { 'aria-label': '上一句 Back', onclick: () => { n--; show(); } }, icon('back'));
      back.disabled = n === 0;
      caption.replaceChildren(b.who ? h('div.who', b.who) : null, words,
        h('div.row', { style: 'justify-content:space-between;margin-top:.6rem;flex-wrap:nowrap' },
          h('div.row', { style: 'flex-wrap:nowrap' }, back, h('button.btn.ghost.round', { 'aria-label': '再听一遍 Hear it again', onclick: () => say(text) }, icon('sound'))),
          h('div.dots', BEATS.map((_, i) => h(i === n ? 'i.on' : 'i'))),
          h('button.btn', { onclick: () => { sfx('tap'); n < BEATS.length - 1 ? (n++, show()) : (hush(), resolve()); } }, '继续 ', icon('next'))));
      say(text);
      if (b.blow) {
        // the characters lift off the signs and blow away, then the village goes grey
        const spots = [[30, 46], [48, 44], [66, 48], [58, 54], [22, 62], [82, 46], [40, 62]];
        FLY.forEach((ch, i) => {
          const f = h('span.flying', { style: `left:${spots[i][0]}%;top:${spots[i][1]}%;--dx:${(Math.random() * 40 + 30) * (i % 2 ? 1 : 1.4)}vw;--dy:-${Math.random() * 40 + 30}vh;--r:${(Math.random() - 0.5) * 120}deg;animation-delay:${i * 0.18}s` }, ch);
          el.append(f);
          setTimeout(() => f.remove(), 4400);
        });
        setTimeout(() => { if (bg.isConnected && BEATS[n].blow) bg.src = 'img/village-blown.png'; }, 1600);
      }
    };
    show();
  });
}

const TOOLS = [['brush', '毛笔', 'brush'], ['lens', '放大镜', 'magnifier'], ['trowel', '小铲子', 'trowel']];
function makeExplorer() {
  return new Promise((resolve) => {
    setBar({ hidden: true });
    let tool = 'brush', accent = 'seal';
    const name = h('input', { type: 'text', maxlength: '12', placeholder: '小名', autocomplete: 'off', id: 'nick' });
    const tools = h('div.choices', TOOLS.map(([key, zh, en]) => h(`button.choice${key === tool ? '.on' : ''}`, {
      onclick: (e) => { tool = key; sfx('tap'); [...tools.children].forEach((c) => c.classList.remove('on')); e.currentTarget.classList.add('on'); },
    }, icon(key), zh, h('small', en))));
    const mode = modeNow();
    const swatches = h('div.swatches', Object.entries(ACCENTS).map(([key, a]) => h(`button.swatch${key === accent ? '.on' : ''}`, {
      'aria-label': `${a.zh} ${a.en}`, style: `background:${a[mode]}`,
      onclick: (e) => { accent = key; sfx('tap'); document.body.style.setProperty('--accent', a[mode]); [...swatches.children].forEach((c) => c.classList.remove('on')); e.currentTarget.classList.add('on'); },
    })));
    const go = h('button.btn.big.wide', { onclick: () => { sfx('reward'); resolve({ nickname: name.value.trim() || '小队员', tool, accent }); } }, '出发！ ', h('small', 'Set off'));
    $('#app').replaceChildren(h('div.make.enter',
      h('div.pic', h('img', { src: 'img/dig.png', alt: '仓颉爷爷和小墨在发掘点 Grandpa Cangjie and Xiaomo at the dig' })),
      h('div.card', { style: 'display:flex;flex-direction:column;gap:1.2rem' },
        h('div', h('h1', '我是小小考古队员'), h('div.muted', 'Make your explorer')),
        h('label.field', { for: 'nick' }, h('span.label', '你的名字 ', h('small', 'Your name')), name),
        h('div.field', h('span.label', '选一个工具 ', h('small', 'Choose your tool')), tools),
        h('div.field', h('span.label', '笔记本的颜色 ', h('small', 'Your notebook colour')), swatches),
        go)));
    window.scrollTo(0, 0);
  });
}

function gate() {
  return new Promise((resolve) => {
    const el = shell();
    el.append(h('img.bg', { src: 'img/village-blown.png', alt: '' }),
      h('div.face', { style: 'left:2.4rem;bottom:14rem' }, h('img', { src: MO, alt: '' })));
    const words = ui('村口|cūn_kǒu 的|de 老|lǎo 牌子|pái_zi 上|shàng ， 还有|hái_yǒu 几个|jǐ_gè 字|zì 看得见|kàn_de_jiàn 。 你|nǐ 认得|rèn_de 吗|ma ？ 不|bú 认得|rèn_de 也|yě 没关系|méi_guān_xi 。', 'A few characters are still on the old signs at the gate. Can you read them? It is fine if you can\'t.', { size: '' });
    el.append(h('div.caption', h('div.who', '小墨'), words,
      h('div.row', { style: 'justify-content:flex-end;margin-top:.6rem' }, h('button.btn', { onclick: () => { sfx('tap'); hush(); resolve(); } }, '看牌子 ', h('small', 'Read the signs')))));
    say('村口的老牌子上，还有几个字看得见。你认得吗？不认得也没关系。');
  });
}

function arrive() {
  return new Promise((resolve) => {
    const el = shell();
    const first = nextNew(1)[0];
    const [zh, py, en] = districtOf(C.chars[first].radicalId);
    el.append(h('img.bg', { src: 'img/dig.png', alt: '' }), h('div.face', { style: 'left:2.4rem;bottom:14rem' }, h('img', { src: CJ, alt: '' })));
    const words = ui(`谢谢|xiè_xie 你|nǐ ！ 我们|wǒ_men 的|de 第一个|dì_yí_gè 发掘点|fā_jué_diǎn 在|zài ${zh}|${py.replace(/ /g, '_')} 。 走|zǒu 吧|ba ！`, `Thank you! Our first dig is at ${en}. Let's go!`, { size: '' });
    el.append(h('div.caption', h('div.who', '仓颉爷爷'), words,
      h('div.row', { style: 'justify-content:flex-end;margin-top:.6rem' }, h('button.btn', { onclick: () => { sfx('tap'); hush(); resolve(); } }, '进村 ', h('small', 'Into the village')))));
    say(`谢谢你！我们的第一个发掘点在${zh}。走吧！`);
  });
}

/** The whole first arrival. Returns when the child is ready for the village. */
export async function opening({ story = true, again = false } = {}) {
  if (story) { await title(); await tell(); }
  if (again) return;
  const ex = await makeExplorer();
  newProfile(ex.nickname, { tool: ex.tool, accent: ex.accent });
  applyTheme();
  await gate();
  await exam();
  await arrive();
}
