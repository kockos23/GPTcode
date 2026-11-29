// Self-contained indexed PNG renderer for the n8n Code sandbox.
export function renderRpmCard(text, atlas) {
  const width = 840
  const source = String(text).normalize("NFC").split("\n")
  const date = source[1]?.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? ""
  const agendaIndex = source.findIndex(line => line.includes("Dnes v kalendári"))
  const outcomes = source.slice(3, agendaIndex < 0 ? undefined : agendaIndex)
    .filter(line => line && !line.includes("Dnešné výsledky") && !line.startsWith("Chief of Staff:"))
  const agenda = agendaIndex < 0 ? [] : source.slice(agendaIndex + 1)
    .filter(line => line && !line.startsWith("Chief of Staff:"))
  const wrap = (line, columns) => {
      const wrapped = []
      let row = ""
      for (const word of line.split(/\s+/)) {
        if (row && row.length + word.length + 1 > columns) {
          wrapped.push(row)
          row = ""
        }
        for (const character of (row ? " " : "") + word) {
          if (row.length === columns) { wrapped.push(row); row = "" }
          row += character
        }
      }
      return [...wrapped, row]
  }
  const priorityLines = outcomes.flatMap((line, i) => wrap(
    line.replace(/^Výsledok:\s*/, ""), i === 0 ? 32 : 48
  ).map(value => ({value, title:i === 0, section:/^(Dôvod|Akcia):/.test(line)}))).slice(0, 24)
  const agendaLines = agenda.flatMap(line => wrap(line.replace(/^•\s*/, ""), 48)).slice(0, 14)
  const priorityHeight = 100 + priorityLines.reduce((total, line) => total + (line.title ? 49 : 32), 0)
  const agendaHeight = 100 + agendaLines.length * 38
  const height = 208 + priorityHeight + agendaHeight + 48
  const pixels = Buffer.alloc((width + 1) * height, 0)
  const rect = (x, y, w, h, color) => {
    for (let row = y; row < y + h; row++) pixels.fill(color, row * (width + 1) + x + 1, row * (width + 1) + x + w + 1)
  }
  const draw = (value, x, y, color, scale = 1) => {
    for (const character of value) {
      const data = atlas[character] || atlas["?"]
      if (data) {
        const glyph = Buffer.from(data, "base64")
        for (let i = 0; i < glyph.length; i++) {
          if (glyph[i] > 110) {
            const left = x + Math.floor((i % 14) * scale)
            const top = y + Math.floor(Math.floor(i / 14) * scale)
            rect(left, top, Math.ceil(scale), Math.ceil(scale), color)
          }
        }
      }
      x += Math.ceil(14 * scale)
    }
  }
  rect(0, 0, width, 185, 3)
  rect(40, 35, 10, 27, 2)
  const dateLabel = date ? date.split("-").reverse().map(Number).join(". ") : ""
  draw("NORA  /  RANNÝ BRIEFING     " + dateLabel, 64, 35, 2)
  draw("Dobré ráno, Tomáš", 40, 90, 1, 2.2)
  rect(40, 208, width - 80, priorityHeight, 1)
  rect(66, 231, 245, 40, 2)
  draw("VÝSLEDKY DŇA", 80, 237, 3)
  let y = 288
  for (const line of priorityLines) {
    draw(line.value, 66, y, line.section ? 5 : 3, line.title ? 1.5 : 1)
    y += line.title ? 49 : 32
  }
  const agendaTop = 228 + priorityHeight
  rect(40, agendaTop, width - 80, agendaHeight, 1)
  draw("DNES V KALENDÁRI", 66, agendaTop + 25, 3, 1.3)
  agendaLines.forEach((line, i) => {
    const top = agendaTop + 73 + i * 38
    rect(66, top, 4, 26, 4)
    draw(line, 82, top, 3)
  })

  const crc32 = data => {
    let crc = -1
    for (const byte of data) {
      crc ^= byte
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
    }
    return (crc ^ -1) >>> 0
  }
  const uint32 = value => { const b = Buffer.alloc(4); b.writeUInt32BE(value); return b }
  const chunk = (kind, data) => {
    const payload = Buffer.concat([Buffer.from(kind), data])
    return Buffer.concat([uint32(data.length), payload, uint32(crc32(payload))])
  }
  const blocks = [Buffer.from([0x78, 0x01])]
  let a = 1, b = 0
  for (const value of pixels) { a = (a + value) % 65521; b = (b + a) % 65521 }
  for (let offset = 0; offset < pixels.length; offset += 65535) {
    const data = pixels.subarray(offset, offset + 65535)
    const header = Buffer.alloc(5)
    header[0] = offset + data.length === pixels.length ? 1 : 0
    header.writeUInt16LE(data.length, 1)
    header.writeUInt16LE(65535 ^ data.length, 3)
    blocks.push(header, data)
  }
  blocks.push(uint32(((b << 16) | a) >>> 0))
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", Buffer.concat([uint32(width), uint32(height), Buffer.from([8, 3, 0, 0, 0])])),
    chunk("PLTE", Buffer.from("f3eef6ffffffd4fa57351431c29ad57a365e", "hex")),
    chunk("IDAT", Buffer.concat(blocks)),
    chunk("IEND", Buffer.alloc(0)),
  ])
}
