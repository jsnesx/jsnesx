function readStr(arr, start, maxLen) {
  const slice = arr.slice(start, start + maxLen);
  let zero = slice.indexOf(0);
  if (zero < 0) zero = slice.length;
  return Array.from(slice.slice(0, zero), x => String.fromCharCode(x)).join('');
}

export class NsfRom {
  constructor(nes, data) {
    if (data[0] != 0x4e || data[1] != 0x45 ||
        data[2] != 0x53 || data[3] != 0x4d || data[4] != 0x1a) {
      // Needs to start with 'NESM\x1a'.
      throw new Error("Not a valid NSF file.");
    }
    data = Uint8Array.from(data);
    this.nes = nes;
    const header = this.header = data.slice(0, 0x80);
    this.nsfVersion = header[5];
    this.totalSongs = header[6];
    this.startingSong = header[7];
    this.loadAddress = header[0x8] | header[0x9] << 8;
    this.initAddress = header[0xa] | header[0xb] << 8;
    this.playAddress = header[0xc] | header[0xd] << 8;
    this.songName = readStr(header, 0x0e, 0x20);
    this.artist = readStr(header, 0x2e, 0x20);
    this.copyright = readStr(header, 0x4e, 0x20);
    this.playSpeedNtsc = header[0x6e] | header[0x6f] << 8;
    this.initialBanks = header.slice(0x70, 0x78);
    this.playSpeedPal = header[0x78] | header[0x79] << 8;
    const palNtsc = header[0x7a];
    const chips = header[0x7b];
    this.flags = {
      pal: Boolean(palNtsc & 3),
      ntsc: Boolean(!(palNtsc & 1) || (palNtsc & 2)),
      vrc6: Boolean(chips & 1),
      vrc7: Boolean(chips & 2),
      fds: Boolean(chips & 4),
      mmc5: Boolean(chips & 8),
      namco163: Boolean(chips & 16),
      subsoft5b: Boolean(chips & 32),
      vt02plus: Boolean(chips & 64),
    };
    this.dataLength = header[0x7d] | header[0x7e] << 8 | header[0x7f] << 16;

    data = data.slice(0x80);
    if (this.dataLength) data = data.slice(0, this.dataLength);
    if (this.initialBanks.some(x => x) && this.loadAddress & 0xfff) {
      data = Uint8Array.from([...new Uint8Array(this.loadAddress & 0xfff), ...data]);
    }
    this.rom = data;
  }
}
