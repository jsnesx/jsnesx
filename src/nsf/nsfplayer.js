import {CPU} from '../cpu.js';
import {PAPU} from '../papu.js';
import {NsfRom} from './nsfrom.js';
import {NsfMapper} from './nsfmapper.js';
import {opdata, opmeta} from '../opdata.js';

export class NsfPlayer {
  constructor(opts) {
    this.opts = {
      onFrame: () => {},
      onAudioSample: null,
      onStatusUpdate: () => {},
      onBreak: () => {},
      preferredFrameRate: 60.002,
      sampleRate: 44100 // Sound sample rate in hz
    };
    if (typeof opts !== "undefined") {
      var key;
      for (key in this.opts) {
        if (typeof opts[key] !== "undefined") {
          this.opts[key] = opts[key];
        }
      }
    }

    this.ui = {
      writeFrame: this.opts.onFrame,
      updateStatus: this.opts.onStatusUpdate
    };
    this.cpu = new CPU(this);
    this.papu = new PAPU(this);
    this.mmap = null; // set in loadROM()
    this.running = false;
    this.debug = {
      break: false,
      logCpu(op, pc) {
        // TODO - consider adding back in a proper debugger, at least
        // to the extent that we can dump a disasm or trace log?
        // Maybe even just emacs-style?  How did we get the existing
        // .byte version???
        const opinf = opdata[op];
        const instr = opmeta.instname[opinf & 0xff];
        //console.log(`$${pc.toString(16)} ${instr}`);
      },
      logMem() {},
      logJmp() {},
      logScanline() {},
      logInterrupt() {},
      logStack() {},
    };

    this.ui.updateStatus("Ready to load a ROM.");

    this.cycles = 0;
    setInterval(() => {
      if (this.cycles > 0) console.log(`Completed ${this.cycles} cycles`);
      this.cycles = 0;
    }, 1000);

    this.romData = null;

    // TODO - need to init these in loadROM
    // this.frameTime = 1000 / this.opts.preferredFrameRate;
    // TODO - read framerates from NSF header?
  }

  // Resets the system
  reset() {
    this.cpu.reset();
    this.papu.reset();
    this.mmap = new NsfMapper(this);
  }

  start(index = this.rom.startingSong, ntsc = true) {
    if (index < 0 || index >= this.rom.totalSongs) throw new Error(`Bad song index`);
    this.reset();
    const cpu = this.cpu;
    cpu.REG_ACC = index;
    cpu.REG_X = ntsc ? 0 : 1;
    cpu.REG_Y = 0;
    cpu.REG_PC = this.rom.initAddress - 1;
    cpu.REG_SP = 0x1ff;
    let instrs = 500000;
    while (cpu.REG_SP !== 0x101) {
      this.cycles += (cpu.emulate() ?? 0);
      if (this.debug.break) {
        this.opts.onBreak(true);
        throw new Error(`Init failed`);
      }
      if (--instrs < 0) throw new Error(`Init never terminated`);
      // TODO - bail out? make this async?
    }
    this.running = true;
  }

  // Depending on NSF header, call this at ~60 or ~50 fps
  // Jump to the PLAY_ADDR, with 0000 on the stack; when
  // stack empties, quit and clock the extra cycles with
  // the APU. (Note: APU is currently _not_ configurable
  frame(fps = 60.002) {
    if (!this.running) throw new Error(`Not running`);
    const cpu = this.cpu;
    const papu = this.papu;
    let remainingCycles = Math.round(1789772.5 / fps);
    cpu.REG_PC = this.rom.playAddress - 1;
    cpu.REG_SP = 0x1ff;
    while (cpu.REG_SP !== 0x101) {
      let cycles = cpu.emulate() ?? 0;
      this.cycles += cycles;
      cycles += cpu.cyclesToHalt;
      cpu.cyclesToHalt = 0;
      remainingCycles -= cycles;
      papu.clockFrameCounter(cycles);
      if (remainingCycles < 0) throw new Error(`Frame never terminated`);
      if (this.debug.break) {
        this.opts.onBreak(true);
        throw new Error(`Emulation failed`);
      }
    }
    while (remainingCycles > 0) {
      const cycles = Math.min(8, remainingCycles);
      remainingCycles -= cycles;
      papu.clockFrameCounter(cycles);
    }
  }

  reloadROM() {
    if (this.romData !== null) {
      this.loadROM(this.romData);
    }
  }

  // Loads a ROM file into the CPU and PPU.
  // The ROM file is validated first.
  loadROM(data) {
    // Load ROM file:
    this.romData = data;
    this.rom = new NsfRom(this, data);
    this.start(this.rom.startingSong);
  }
}
