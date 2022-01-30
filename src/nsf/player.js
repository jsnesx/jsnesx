import {NsfPlayer} from './nsfplayer.js';
import {Speakers} from '../fe/speakers.js';
import {FrameTimer} from '../fe/frametimer.js';

const bufferLog = /*() => {}; // /**/ console.log.bind(console);

class Player {
  constructor() {
    this.running = false;
    this.paused = true;
    this.loading = true;
    this.nsfFile = null;
    this.currentTrack = 0;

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
        console.log(`Execution halted: ${this.nes.crashMessage}`);
        this.stop();
      }
    });

    this.frameTimer = new FrameTimer({
      onGenerateFrame: () => {
        if (!this.nes.running) this.stop();
        this.nes.papu.soundEnabled = this.speakers.enabled = true;
        this.nes.frame();
      },
      onWriteFrame() {},
      onSkipFrame() {},
    });
  }

  async load(data) {
    if (this.running) this.stop();
    this.loading = false;
    this.running = false;
    this.paused = true;

    let nsf = this.nsfFile = new Uint8Array(data);
    this.nes.loadROM(nsf);
    this.currentTrack = this.nes.rom.startingSong;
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
    main.innerText = `${this.currentTrack + 1} / ${this.nes.rom.totalSongs}`;
  }

  prevTrack() {
    if (this.currentTrack < 1) return;
    this.stop();
    this.start(this.currentTrack - 1);
    main.innerText = `${this.currentTrack + 1} / ${this.nes.rom.totalSongs}`;
  }
}

const data = window['localStorage'].getItem('nsf');
const upload = document.getElementById('pick-file');
const main = document.getElementById('main');
const player = window.player = new Player();

if (data) {
  player.load(Uint8Array.from(
    new Array(data.length / 2).fill(0).map(
      (_, i) => Number.parseInt(
        data[2 * i] + data[2 * i + 1], 16))));
}
upload.addEventListener('change', () => {
  const file = upload.files[0];
  const reader = new FileReader();
  reader.addEventListener('loadend', () => {
    const raw = new Uint8Array(reader.result);
    const str = Array.from(raw, x => x.toString(16).padStart(2, 0)).join('');
    window['localStorage'].setItem('nsf', str);
    player.load(raw);
  });
  reader.readAsArrayBuffer(file);
});

document.addEventListener('keydown', (e) => {
  switch (e.code) {
  case 'Space':
    player.handlePauseResume();
    break;
  case 'ArrowLeft': 
    player.prevTrack();
    break;
  case 'ArrowRight': 
    player.nextTrack();
    break;
  }  
});
