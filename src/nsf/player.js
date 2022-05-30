import {NsfPlayer} from './nsfplayer.js';
import {Debug} from '../debug.js';
import {Speakers} from '../fe/speakers.js';
import {FrameTimer} from '../fe/frametimer.js';
import {Component} from '../fe/component.js';
import {FileSystem} from '../fe/fs.js';
import {Menu} from '../fe/menu.js';
import * as debug from '../fe/debugger.js';
import {ApuTracker} from './tracker.js';

const bufferLog = /*() => {}; // /**/ console.log.bind(console);

class Player {
  constructor() {
    this.running = false;
    this.paused = true;
    this.loading = true;
    this.romName = null;
    this.nsfFile = null;
    this.currentTrack = 0;

    this.fs = new FileSystem();
    this.hash = {};
    for (const component of window.location.hash.substring(1).split('&')) {
      const split = component.split('=');
      this.hash[split[0]] = decodeURIComponent(split[1]);
    }

    this.speakers = new Speakers({
      onBufferUnderrun: (actualSize, desiredSize) => {
        if (!this.running || this.paused) return;
        // Skip a frame so audio remains consistent. This happens for
        // a variety of reasons:
        // - Frame rate is not quite 60fps, so sometimes buffer empties
        // - Page is not visible, so requestAnimationFrame doesn't get fired.
        //   In this case emulator still runs at full speed, but timing is
        //   done by audio instead of requestAnimationFrame.
        // - System can't run emulator at full speed. In this case it'll stop
        //    firing requestAnimationFrame.
       bufferLog("Buffer underrun, running another frame to try and catch up");
       this.nes.frame();
        // desiredSize will be 2048, and the NES produces 1468 samples on each
        // frame so we might need a second frame to be run. Give up after that
        // though -- the system is not catching up
        if (this.speakers.buffer.size() < desiredSize) {
          bufferLog("Still buffer underrun, running a second frame");
          this.nes.frame();
        }
      }
    });

    this.nes = window.nes = new NsfPlayer({
      onStatusUpdate: console.log,
      onAudioSample: this.speakers.writeSample.bind(this.speakers),
      onBreak: () => {
        this.stop();
      }
    });

    this.frameTimer = new FrameTimer({
      onGenerateFrame: () => {
        if (!this.nes.running) this.stop();
        this.nes.papu.soundEnabled = this.speakers.enabled = true;
        this.nes.frame();
      },
      onWriteFrame: () => {
        for (const component of this.components()) {
          component.frame();
        }
      },
      onSkipFrame: () => {},
    });

    this.load(this.hash['nsf']);
  }

  setHash(key, value) {
    const components = [];
    for (const component of window.location.hash.substring(1).split('&')) {
      if (!component) continue;
      const split = component.split('=');
      if (split[0] === key) {
        components.push(`${key}=${encodeURIComponent(value)}`);
        key = undefined;
      } else {
        components.push(component);
      }
    }
    if (key) components.push(`${key}=${encodeURIComponent(value)}`);
    window.location.hash = '#' + components.join('&');
    this.hash[key] = value;
  }

  async load(romName = undefined, data = undefined) {
    if (!data && romName) {
      this.romName = romName;
      const file = await this.fs.open(romName);
      if (file) data = file.data;
    }
    if (!data) {
      const file = await this.fs.pick('Select an NSF file', 'nsf');
      if (file) {
        data = file.data;
        this.setHash('nsf', this.romName = file.name);
      }
    }
    if (!data) throw new Error(`No data`);

    if (this.running) this.stop();
    this.loading = false;
    this.running = false;
    this.paused = true;

    let nsf = this.nsfFile = new Uint8Array(data);
    this.nes.loadROM(nsf);
    this.currentTrack = this.nes.rom.startingSong;
  }

  * components() {
    for (const el of document.querySelectorAll('#grid > .component')) {
      // for now, just auto-create the Trace component if it's not there.
      const component = Component.map.get(el);
      if (component) yield component;
    }
  }

  start(index = undefined) {
    if (index != null || !this.running) {
      this.currentTrack = index ?? this.currentTrack;
      this.nes.start(index);
    } else if (!this.paused) return;
    this.running = true;
    this.paused = false;
    this.speakers.start();
    if (!this.frameTimer.running) this.frameTimer.start();
    //this.speakers.start();
    // this.fpsInterval = setInterval(() => {
    //   bufferLog(`FPS: ${this.nes.getFPS()}`);
    // }, 1000);
  }

  stop() {
    if (this.paused) return;
    this.paused = true;
    this.frameTimer.stop();
    this.speakers.stop();
    //clearInterval(this.fpsInterval);
    // TODO - consider not bringing this up automatically?
    // instead find a different way to indicate we're paused?
    //if (!trace) new debug.Trace(this.nes, () => this.start()).step();
    for (const component of this.components()) {
      // if (component instanceof debug.Trace) trace = component;
      component.step();
    }
  }

  handlePauseResume() {
    if (this.paused) {
      this.start();
    } else {
      this.stop();
    }
  }

  nextTrack() {
    if (this.currentTrack + 1 >= this.nes.rom.totalSongs) return;
    this.stop();
    this.start(this.currentTrack + 1);
    controls.innerText = `${this.currentTrack + 1} / ${this.nes.rom.totalSongs}`;
  }

  prevTrack() {
    if (this.currentTrack < 1) return;
    this.stop();
    this.start(this.currentTrack - 1);
    controls.innerText = `${this.currentTrack + 1} / ${this.nes.rom.totalSongs}`;
  }
}

const controls = document.getElementById('controls');
const player = window.player = new Player();

// const main = document.getElementById('main');
// const data = window['localStorage'].getItem('nsf');
// const upload = document.getElementById('pick-file');

// if (data) {
//   player.load(Uint8Array.from(
//     new Array(data.length / 2).fill(0).map(
//       (_, i) => Number.parseInt(
//         data[2 * i] + data[2 * i + 1], 16))));
// }
// upload.addEventListener('change', () => {
//   const file = upload.files[0];
//   const reader = new FileReader();
//   reader.addEventListener('loadend', () => {
//     const raw = new Uint8Array(reader.result);
//     const str = Array.from(raw, x => x.toString(16).padStart(2, 0)).join('');
//     window['localStorage'].setItem('nsf', str);
//     player.load(raw);
//   });
//   reader.readAsArrayBuffer(file);
// });

document.addEventListener('keydown', (e) => {
  switch (e.code) {
  case 'Space':
  case 'KeyP':
    player.handlePauseResume();
    break;
  case 'Comma':
    player.nes.playbackSpeed += 0.5;
    break;
  case 'Period':
    player.nes.playbackSpeed = Math.max(1, player.nes.playbackSpeed - 0.5);
    break;
  case 'ArrowLeft': 
    player.prevTrack();
    break;
  case 'ArrowRight': 
    player.nextTrack();
    break;
  }  
});

new Menu('File')
    // TODO - file manager
    .addItem('Load NSF', () => player.load());
new Menu('Debug')
    .addItem('Trace', () => {
      player.nes.debug = new Debug(player.nes);
      new debug.Trace(player.nes, () => player.start()).step();
    })
    .addItem('Memory Viewer', () => new debug.MemoryViewer(player.nes))
    .addItem('Watch Page', () => debug.promptForNumbers('Pages', pages => {
      for (const page of pages) new debug.WatchPage(player.nes, page);
    }))
    .addItem('Watch Registers', () => new debug.WatchReg(player.nes))
    .addItem('Mixer', () => new debug.ApuMixerPanel(player.nes))
    .addItem('APU Writes', () => new ApuWrites(player.nes))
    .addItem('APU Tracker', () => new ApuTracker(player.nes))
;

class ApuWrites extends Component {
  constructor(nes) {
    super();
    this.nes = nes;
    this.addCornerButton('o', () => this.clear());
    this.element.classList.add('trace');
    this.trace = document.createElement('div');
    this.element.appendChild(this.trace);
    this.element.appendChild(document.createElement('div')); // unused for style
    this.index = 0;
  }
  clear() {
    while (this.trace.firstChild) this.trace.firstChild.remove();
    this.index = 0;
    this.nes.mmap.apuWrites = [];
  }
  frame() {
    for (const [f, c, a, v, pc] of this.nes.mmap.apuWrites.slice(this.index)) {
      let line = document.createElement('div');
      line.textContent = `${f}: $${a.toString(16)} <= $${
                          v.toString(16).padStart(2, '0')} (%${
                          v.toString(2).padStart(8, '0')}) @ $${
                          pc.toString(16).padStart(4, '0')}`;
      this.trace.appendChild(line);
    }
    this.index = this.nes.mmap.apuWrites.length;
  }
}
