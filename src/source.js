import {CodeDataLog} from './cdl.js';
import {affected, opdata, opmeta} from './opdata.js';

// TODO - make some sort of fact engine?
//   e.g. "offset X at cpu Y has banks Z,W loaded and A=42"
//        "cpu Y with banks from offset X is code"
//        "write to 8000 at X"

// Working in passes seems like the way to go.
//  - given all known code spots, disassemble
//  - may not know what the banks are tho
//  - need to re-enter passes when we get more info...?
//  - go back and forth?
//  - change JSR $8123 to JSR $08123
//  - "needs bank" flag on code offsets?

/**
 * A more semantically meaningful source.
 * Takes a PRG binary and optionally a *.cdl file as input.
 */
export class Source {

  constructor(prg, mapper) {
    this.prg = prg;  // uint8array
    this.mapper = mapper;

    // TODO - assert that this is a power of two?
    this.bankMask = (this.prg.length >>> 13) - 1;

    this.a = new ValueTracker(prg.length);
    this.x = new ValueTracker(prg.length);
    this.y = new ValueTracker(prg.length);
    this.banks = [
      new ValueTracker(prg.length, this.bankMask),
      new ValueTracker(prg.length, this.bankMask),
      new ValueTracker(prg.length, this.bankMask),
      new ValueTracker(prg.length, this.bankMask),
    ];
    this.text = new Map(); // offset => [bytes, line]
    
    this.bank = new Uint8Array(prg.length).fill(0xff); // only 0..3 allowed
    this.cdl = new CodeDataLog({rom: {rom: prg, vrom: new Uint8Array(0)}});
    this.entryPoints = new Map(); // Map<offset: number => banks: number[]>
  }

  disassemble(offset, banks) { // offset: number, banks: number[]
    if (this.text[offset]) return;
    const op = this.prg[offset];
    const opinf = opdata[op];
    const instr = opmeta.instname[opinf & 0xff];
    const effect = affected[instr];
    const size = opmeta.addrsize[(opinf >> 8) & 0xff];
    const continuations = []; // [number, effect]
    const abrupt = /^RT[IS]|JMP|JSR|BRK/.test(instr);
    if (!abrupt) continuations.push([offset + size + 1, effect]);
    if (instr === 'JSR') continuations.push([offset + size + 1, 'abcdnvxyz']);
    if (/JMP|JSR/.test(instr)) {
      // need to know what bank we're in...!
      continuations.push([
    }
    if (/LD[AXY]/.test(instr) && (opinf & 0xff00) === 0x500) {
      // immediate
      const val = this.prg[offset + 1];
      if (instr === 'LDA') this.a.add(offset + 2, value);
      if (instr === 'LDX') this.x.add(offset + 2, value);
      if (instr === 'LDY') this.y.add(offset + 2, value);
    } else {
      if (this.a.isUnique(offset) && !/a/.test(effect)) {
        this.a.add(offset + size + 1, this.a.get(offset + 1));
      }
      if (this.x.isUnique(offset) && !/x/.test(effect)) {
        this.x.add(offset + size + 1, this.x.get(offset + 1));
      }
      if (this.y.isUnique(offset) && !/y/.test(effect)) {
        this.y.add(offset + size + 1, this.y.get(offset + 1));
      }
    }
    if (!abrupt) continuations
    if (!abrupt) this.entryPoints.
      
    }
  }

  // Figure out a compatible bank for the offset.
  findBank(offset) {
    const bank = offset >>> 13;
    for (let i = 0; i < 4; i++) {
      if (this.banks[i].get(offset) === bank) return i;
    }
    return null;
  }
}


// Tracks possible values of registers at all loci.
// Also tracks values of pages.
class ValueTracker {
  constructor(len, mask = 0xff) {
    this.data = new Array(Number(len));
    this.mask = mask;
    this.locked = false;
  }

  add(offset, val) {
    if (val === null) {
      this.data[offset] = null;
    } else if (this.data[offset] === undefined) {
      this.data[offset] = val & this.mask;
    } else if (this.data[offset] === val) {
      return;
    } else if (this.locked) {
      throw new Error(`locked`);
    } else {
      this.data[offset] = null;
    }
  }

  isUnknown(offset) {
    return this.data[offset] === undefined;
  }

  isUnique(offset) {
    return this.data[offset] != null;
  }

  isMany(offset) {
    return this.data[offset] === null;
  }

  get(offset) {
    return this.data[offset];
  }
}


// Provides simple information about mappers and how to interpret
// them for disassembly.
class Mapper {

  init(source) {
    // initialize the fixed banks?
  }
  
}

class MMC3 extends Mapper {
  init(source) {
    for (let i = 0; i < source.prg.length; i++) {
      source.banks[2].add(i, 0xfe);
      source.banks[3].add(i, 0xff);
    }
    source.banks[2].locked = true;
    source.banks[3].locked = true;
  }

  

}
