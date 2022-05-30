import * as utils from '../utils.js';
import {Savestate} from '../wire.js';

export class NsfMapper {
  constructor(nes) { // NOTE: nes is actually an NsfPlayer
    this.nes = nes;

    // Included verbatim in snapshots.
    this.prgRam = null;
    this.prgBanks = []; // array of actually-paged-in pages
    this.allPrgPages = [];
    this.apuWrites = []; // [frame, cycle, reg, value, PC]

    const nullFunc = () => 0;
    this.prgLoad = new Array(0x10000).fill(nullFunc);
    this.prgWrite = new Array(0x10000).fill(nullFunc);
    this.initializeCpuRam();
    this.initializeApuRegisters();
    this.initializePrgRegisterMapping();
    this.initializePrgRam();
    this.initializePrgRomBanks();
  }

  swapPrg4k(bank, page) {
    this.prgBanks[bank] = this.allPrgPages[page % this.allPrgPages.length];
  }

  initializeCpuRam() {
    const ram = this.nes.cpu;
    const load = (x) => ram[x & 0x7ff];
    const write = (v, x) => ram[x & 0x7ff] = v;
    for (let i = 0; i < 0x2000; i++) {
      this.prgLoad[i] = load;
      this.prgWrite[i] = write;
    }
  }

  initializeApuRegisters() {
    const papu = this.nes.papu;
    // APU registers
    const write = (v, a) => {
      papu.writeReg(a, v);
      this.apuWrites.push([this.nes.frameNumber, papu.cycleCounter, a, v, this.nes.cpu.REG_PC + 1]);
    }
    for (let a = 0x4000; a < 0x4016; a++) {
      if (a === 0x4014) continue;
      this.prgWrite[a] = write;
    }
    // 4015 APU Status
    this.prgLoad[0x4015] = papu.readStatus.bind(papu);
  }

  initializePrgRegisterMapping() {
    // TODO - write
    const swap = (val, addr) => {
      this.swapPrg4k(addr & 7, val);
    };
    for (let a = 0x5ff8; a < 0x6000; a++) {
      this.prgWrite[a] = swap;
    }
  }

  /**
   * Handles register loads.  Loads from CPU RAM or PRG ROM will not
   * work correctly and should instead be handled by CPU.prototype.load.
   */
  load(address) {
    return this.prgLoad[address](address);
  }

  /**
   * Handles register writes.  Writes to CPU RAM will not work correctly and
   * should instead be handled by CPU.prototype.load.
   */
  write(address, value) {
    this.prgWrite[address](value, address);
  }

  initializePrgRam() {
    // May be overwritten to handle paging, etc.
    this.prgRam = new Uint8Array(0x2000);
    const write = (val, addr) => this.prgRam[addr & 0x1fff] = val;
    const load = (addr) => this.prgRam[addr & 0x1fff];
    for (let a = 0x6000; a < 0x8000; a++) {
      this.prgWrite[a] = write;
      this.prgLoad[a] = load;
    }
  }

  initializePrgRomBanks() {
    // Handle initial banks and/or load address
    const rom = this.nes.rom;
    const swaps = rom.initialBanks.some(x => x);
    if (swaps) {
      console.log(`Initializing bank swapping`);
      for (let i = 0; i < rom.rom.length; i += 0x1000) {
        this.allPrgPages.push(rom.rom.subarray(i, i + 0x1000));
      }
      for (let i = 0; i < 8; i++) {
        this.prgBanks[i] =
            this.allPrgPages[rom.initialBanks[i] % this.allPrgPages.length];
      }
      this.initializePrgRomMapping();
    } else {
      console.log(`Initializing fixed loading`);
      function load(addr) {
        return rom.rom[addr - rom.loadAddress];
      }
      for (let i = 0; i < rom.rom.length; i++) {
        const addr = rom.loadAddress + i;
        if (addr < 0x8000) {
          this.prgWrite[addr](addr, rom.rom[i]);
        } else if (addr < 0x10000) {
          this.prgLoad[addr] = load;
        } else {
          break;
        }
      }
    }
  }

  initializePrgRomMapping() {
    // 4k banks
    const load = (addr) => this.prgBanks[(addr & 0x7fff) >>> 12][addr & 0x0fff];
    for (let a = 0x8000; a < 0x10000; a++) {
      this.prgLoad[a] = load;
    }
  }

  // Returns an opaque symbol for banked memory to be passed to prgRomAddress,
  // or null for unbanked memory
  prgRomBank(addr) {
    if (!this.prgBanks.length) return 0;
    if (addr < 0x8000) return null;
    return this.prgBanks[(addr & 0x7fff) >>> 12].byteOffset >>> 12;
  }

  // Return the address into the ROM for the given bank and memory address.  This
  // is used for reconstructing CPU logs from traces.
  prgRomAddress(bank, addr) {
    if (!this.prgBanks.length) return addr & 0x7fff;
    if (bank == null) bank = this.prgRomBank(addr);
    const a = (bank << 13) | (addr & 0x1fff);
//    if (a == 0x383c6) debugger;
    return a;
  }
}
