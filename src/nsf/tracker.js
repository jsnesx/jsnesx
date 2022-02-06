import {Component} from '../fe/component.js';
import {child, text, link, fmt} from '../fe/utils.js';

const cpf = Math.round(1789772.5 / 60.002);


export class ApuTracker extends Component {
  constructor(nes) {
    super();
    this.nes = nes; // NsfPlayer
    this.data = this.nes.mmap.apuWrites || [];
    this.element.classList.add('tracker');
    const top = child(this.element, 'div');
    link(top, '[record]', () => this.record());
    text(top, ' ');
    link(top, '[playback]', () => this.playback());
    text(top, ' ');
    link(top, '[stop]', () => this.nes.apuPlayback = null);
    const header = child(this.element, 'div');
    header.classList.add('header');
    text(child(header, 'div'),
         'Frame|17 15|00 01 02 03|04 05 06 07|08 09 0a 0b|0c 0d 0e 0f|10 11 12 13');
    text(child(header, 'div'),
         '-----|-----|-----------|-----------|-----------|-----------|-----------');
    this.track = child(this.element, 'div');
    this.track.classList.add('track');
    this.track.addEventListener('click', (e) => this.click(e));
    this.track.addEventListener('keyup', (e) => this.keyup(e));
    this.focus = null; // [fr, reg, row=0]
    this.focusEl = null;
    this.curFrame = null;
  }

  click(e) {}
  keyup(e) {}

  record() {
    this.nes.mmap.apuWrites = [];
    // TODO - start if not running?
  }

  setFocus() {
    // sets the focus 
  }

  playback() {
    // can press button again to reflow the table?
    this.nes.apuPlayback = this.data = this.nes.mmap.apuWrites;
    this.nes.frameNumber = 0;
    // populate the track div
    this.populate();
  }

  populate() {
    const track = this.track;
    while (track.children.length) {
      track.lastChild.remove();
    }
    let frame = 0;
    let subFrame = -1;
    let curLine = null;
    let populated = new Set();
    const addFrame = () => {
      // only called if frame too low...?
      if (!curLine) makeFrame();
      curLine = null;
      populated.clear();
      frame++;
      subFrame = -1;
    };
    const makeFrame = () => {
      populated.clear();
      curLine = child(track, 'div');
      curLine.dataset['frame'] = frame;
      curLine.dataset['subframe'] = ++subFrame;
      text(curLine, `${String(frame).padStart(5, '0')}|`);
      for (let a of ADDRS) {
        const item = child(curLine, 'span');
        text(item, '--');
        item.dataset['addr'] = a;
        if (a === 0x4013) continue;
        const sep = a === 0x4017 ? ' ' : a === 0x4015 || (a & 3) === 3 ? '|' : ' ';
        text(curLine, sep);
      }
    };

    const handle = ([f, c, a, v]) => {
      while (f > frame) {
        addFrame();
      }
      if (!curLine || populated.has(a)) {
        makeFrame();
      }
      populated.add(a);
      const child = curLine.children[REV_ADDRS.get(a)];
      child.dataset['value'] = v;
      child.textContent = v.toString(16).padStart(2, '0');
    }

    this.data.forEach(handle);

    // TODO - handle buffer to prevent underruns at end, or else loop
  }

  getFrameLine(frame) {
    let i = frame;
    let child = this.track.children[i];
    while (child && Number(child.dataset['frame'] < i)) {
      child = this.track.children[i += (frame - child.dataset['frame'])];
    }
    return child;
  }

  frame() {
    // TODO - find a way to slow playback down???

    if (this.curFrame) this.curFrame.classList.remove('cur');
    this.curFrame =
        this.getFrameLine(Math.round(this.nes.frameNumber / this.nes.playbackSpeed));
    if (this.curFrame) {
      // TODO - vsync?
      this.curFrame.classList.add('cur');
      this.curFrame.scrollIntoViewIfNeeded();
    }          
  }
}

const ADDRS = [
  0x4017,
  0x4015,
  ...Array.from({length: 20}, (_, i) => 0x4000|i),
];
const REV_ADDRS = new Map(ADDRS.map((a, i) => [a, i]));
