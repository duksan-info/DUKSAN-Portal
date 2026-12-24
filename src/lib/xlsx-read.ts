/**
 * 엑셀(.xlsx) 파일에서 시트별 글자만 읽는 작은 읽기 도구
 *
 * - 브라우저에서 바로 읽으므로 파일을 서버로 보내지 않습니다. 새 패키지도 쓰지 않습니다.
 * - 칸의 값은 모두 글자로 돌려줍니다. 날짜 칸은 YYYY-MM-DD로 바꿉니다. 수식은 엑셀이 마지막으로 계산해 둔 값을 씁니다.
 * - 서식, 그림, 병합 정보는 읽지 않습니다. (병합된 칸은 왼쪽 위 칸에만 값이 있습니다)
 */

export type XlsxRow = {
  /** 엑셀에 보이는 행 번호 */
  no: number;
  /** A열부터 차례대로 */
  cells: string[];
};

export type XlsxSheet = {
  name: string;
  hidden: boolean;
  rows: XlsxRow[];
  /** 메모나 댓글이 달린 칸의 주소 */
  noteCells: string[];
};

/** 화면에 그대로 보여 줘도 되는 읽기 오류 */
export class XlsxReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "XlsxReadError";
  }
}

export const XLSX_MAX_BYTES = 30 * 1024 * 1024;
const UNPACKED_MAX_BYTES = 300 * 1024 * 1024;

// ============================================================================
// 압축 풀기
// ============================================================================

type ZipEntry = { method: number; packed: number; size: number; offset: number };

function readZipDirectory(bytes: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= 0 && i >= bytes.length - 22 - 0xffff; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new XlsxReadError("엑셀 파일이 끝까지 저장되지 않았습니다. 엑셀에서 다시 저장한 뒤 올려 주세요.");

  const names = new TextDecoder("utf-8");
  const entries = new Map<string, ZipEntry>();
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) {
      throw new XlsxReadError("엑셀 파일을 읽을 수 없습니다. 엑셀에서 다시 저장한 뒤 올려 주세요.");
    }
    const nameLength = view.getUint16(at + 28, true);
    const entry = {
      method: view.getUint16(at + 10, true),
      packed: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true),
    };
    total += entry.size;
    entries.set(names.decode(bytes.subarray(at + 46, at + 46 + nameLength)), entry);
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  if (total > UNPACKED_MAX_BYTES) throw new XlsxReadError("파일이 너무 큽니다. 필요 없는 시트를 지우고 올려 주세요.");
  return entries;
}

async function unzipText(bytes: Uint8Array, entry: ZipEntry): Promise<string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
  const packed = bytes.slice(start, start + entry.packed);
  if (entry.method === 0) return new TextDecoder("utf-8").decode(packed);
  if (entry.method !== 8) throw new XlsxReadError("지원하지 않는 방식으로 압축된 파일입니다. 엑셀에서 다시 저장한 뒤 올려 주세요.");
  let inflate: DecompressionStream;
  try {
    inflate = new DecompressionStream("deflate-raw");
  } catch {
    throw new XlsxReadError("이 브라우저에서는 엑셀 파일을 읽을 수 없습니다. 크롬이나 엣지를 최신으로 올린 뒤 다시 시도해 주세요.");
  }
  return new Response(new Blob([packed]).stream().pipeThrough(inflate)).text();
}

// ============================================================================
// XML 읽기 (엑셀이 쓰는 단순한 구조만 다룹니다)
// ============================================================================

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

function decodeXml(text: string): string {
  return text
    .replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (whole, hex, dec, name) => {
      if (hex) return String.fromCodePoint(parseInt(hex, 16));
      if (dec) return String.fromCodePoint(Number(dec));
      return ENTITIES[String(name).toLowerCase()] ?? whole;
    })
    // 엑셀은 글자로 쓸 수 없는 문자를 _x000D_처럼 적습니다.
    .replace(/_x([0-9a-f]{4})_/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\r\n?/g, "\n");
}

const attrOf = (attrs: string, name: string): string | null => {
  const m = attrs.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`));
  return m ? decodeXml(m[1] ?? m[2] ?? "") : null;
};

/** 이름이 같은 요소를 차례로 꺼냅니다. 같은 이름이 겹쳐 들어가지 않는 요소에만 씁니다. */
function* elements(xml: string, name: string): Generator<{ attrs: string; body: string }> {
  const re = new RegExp(`<(?:\\w+:)?${name}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${name}>)`, "g");
  for (const m of xml.matchAll(re)) yield { attrs: m[1] ?? "", body: m[2] ?? "" };
}

/** 글자 조각을 이어 붙입니다. 한자 옆의 읽는 소리(rPh)는 뺍니다. */
function textOf(xml: string): string {
  let out = "";
  for (const t of elements(xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, ""), "t")) out += decodeXml(t.body);
  return out;
}

// ============================================================================
// 날짜 서식
// ============================================================================

const isBuiltInDate = (id: number) => (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58);

function isDateFormat(code: string): boolean {
  const plain = code
    .split(";")[0]
    .replace(/"[^"]*"/g, "")
    .replace(/\\./g, "")
    .replace(/\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, "");
  return /[ymdhs]/i.test(plain) && !/general/i.test(plain);
}

function readDateStyles(xml: string): boolean[] {
  const custom = new Map<number, string>();
  for (const f of elements(xml, "numFmt")) custom.set(Number(attrOf(f.attrs, "numFmtId")), attrOf(f.attrs, "formatCode") ?? "");
  const [cellXfs] = elements(xml, "cellXfs");
  return [...elements(cellXfs?.body ?? "", "xf")].map((xf) => {
    const id = Number(attrOf(xf.attrs, "numFmtId") ?? 0);
    const code = custom.get(id);
    return code === undefined ? isBuiltInDate(id) : isDateFormat(code);
  });
}

/** 엑셀 날짜 번호를 YYYY-MM-DD로 바꿉니다. 시각이 함께 있으면 시:분까지 붙입니다. */
function dateText(serial: number, uses1904: boolean): string {
  const minutes = Math.round(serial * 24 * 60);
  const iso = new Date(Date.UTC(1899, 11, 30 + (uses1904 ? 1462 : 0)) + minutes * 60_000).toISOString();
  if (serial < 1) return iso.slice(11, 16);
  return minutes % (24 * 60) === 0 ? iso.slice(0, 10) : `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}

// ============================================================================
// 시트
// ============================================================================

function columnIndex(ref: string): number {
  let n = 0;
  for (const ch of ref) {
    const code = ch.charCodeAt(0);
    if (code < 65 || code > 90) break;
    n = n * 26 + (code - 64);
  }
  return n - 1;
}

function readSheetRows(xml: string, strings: readonly string[], dateStyles: readonly boolean[], uses1904: boolean): XlsxRow[] {
  const rows: XlsxRow[] = [];
  let lastNo = 0;
  for (const row of elements(xml, "row")) {
    const no = Number(attrOf(row.attrs, "r")) || lastNo + 1;
    lastNo = no;
    const cells: string[] = [];
    let lastCol = -1;
    for (const c of elements(row.body, "c")) {
      const ref = attrOf(c.attrs, "r");
      const col = ref ? columnIndex(ref) : lastCol + 1;
      lastCol = col;
      if (!c.body || col < 0 || col > 200) continue;
      const type = attrOf(c.attrs, "t");
      const [v] = elements(c.body, "v");
      const raw = v ? decodeXml(v.body) : "";
      let text = raw;
      if (type === "s") text = strings[Number(raw)] ?? "";
      else if (type === "inlineStr") text = textOf(c.body);
      else if (type === "e") text = "";
      else if (type === "b") text = raw === "1" ? "TRUE" : "FALSE";
      else if (type === "d") text = raw.slice(0, 10);
      else if (type !== "str" && raw !== "") {
        const n = Number(raw);
        if (Number.isFinite(n)) text = dateStyles[Number(attrOf(c.attrs, "s") ?? 0)] ? dateText(n, uses1904) : String(n);
      }
      if (text === "") continue;
      while (cells.length < col) cells.push("");
      cells[col] = text;
    }
    if (cells.length > 0) rows.push({ no, cells });
  }
  return rows;
}

const resolvePath = (base: string, target: string) => {
  if (target.startsWith("/")) return target.slice(1);
  const parts = base.split("/").slice(0, -1);
  for (const p of target.split("/")) {
    if (p === "..") parts.pop();
    else if (p !== ".") parts.push(p);
  }
  return parts.join("/");
};

/** 엑셀 파일의 모든 시트를 읽습니다. 숨긴 시트도 hidden 표시와 함께 돌려줍니다. */
export async function readXlsx(data: ArrayBuffer): Promise<XlsxSheet[]> {
  const bytes = new Uint8Array(data);
  if (bytes.length > XLSX_MAX_BYTES) throw new XlsxReadError("30MB가 넘는 파일은 올릴 수 없습니다.");
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
    throw new XlsxReadError("옛 엑셀 형식(.xls)이거나 암호가 걸린 파일입니다. 암호를 풀고 .xlsx로 저장한 뒤 올려 주세요.");
  }
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new XlsxReadError("엑셀(.xlsx) 파일이 아니거나 문서 보안이 걸려 있습니다. 보안을 푼 .xlsx 파일을 올려 주세요.");
  }

  const zip = readZipDirectory(bytes);
  const read = async (path: string) => {
    const entry = zip.get(path);
    return entry ? unzipText(bytes, entry) : null;
  };
  const readRels = async (path: string) => {
    const at = path.lastIndexOf("/") + 1;
    const xml = await read(`${path.slice(0, at)}_rels/${path.slice(at)}.rels`);
    return [...elements(xml ?? "", "Relationship")].map((r) => ({
      id: attrOf(r.attrs, "Id") ?? "",
      type: attrOf(r.attrs, "Type") ?? "",
      path: resolvePath(path, attrOf(r.attrs, "Target") ?? ""),
    }));
  };

  const [root] = [...elements((await read("_rels/.rels")) ?? "", "Relationship")].filter((r) => attrOf(r.attrs, "Type")?.endsWith("/officeDocument"));
  const bookPath = root ? resolvePath("", attrOf(root.attrs, "Target") ?? "") : "xl/workbook.xml";
  const book = await read(bookPath);
  if (!book) throw new XlsxReadError("엑셀 통합 문서가 아닙니다. .xlsx 파일인지 확인해 주세요.");
  const rels = await readRels(bookPath);
  const partOf = (kind: string) => rels.find((r) => r.type.endsWith(`/${kind}`))?.path;

  const stringsXml = await read(partOf("sharedStrings") ?? "xl/sharedStrings.xml");
  const strings = [...elements(stringsXml ?? "", "si")].map((si) => textOf(si.body));
  const dateStyles = readDateStyles((await read(partOf("styles") ?? "xl/styles.xml")) ?? "");
  const uses1904 = /<(?:\w+:)?workbookPr\b[^>]*\bdate1904\s*=\s*["'](?:1|true)["']/.test(book);

  const sheets: XlsxSheet[] = [];
  const [list] = elements(book, "sheets");
  for (const s of elements(list?.body ?? "", "sheet")) {
    const path = rels.find((r) => r.id === attrOf(s.attrs, "(?:\\w+:)?id"))?.path;
    const xml = path ? await read(path) : null;
    if (!path || !xml) continue;
    const notes = (await readRels(path)).find((r) => r.type.endsWith("/comments"));
    const notesXml = notes ? await read(notes.path) : null;
    sheets.push({
      name: attrOf(s.attrs, "name") ?? "",
      hidden: (attrOf(s.attrs, "state") ?? "visible") !== "visible",
      rows: readSheetRows(xml, strings, dateStyles, uses1904),
      noteCells: [...elements(notesXml ?? "", "comment")].map((c) => attrOf(c.attrs, "ref") ?? "").filter(Boolean),
    });
  }
  return sheets;
}
