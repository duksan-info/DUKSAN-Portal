import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { readXlsx } from "./xlsx-read";

/** 시험용 .xlsx를 만듭니다. deflate가 false인 파일은 압축하지 않고 넣습니다. */
function makeZip(files: Record<string, string>, deflate = true): ArrayBuffer {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text, "utf8");
    const body = deflate ? deflateRawSync(raw) : raw;
    const path = Buffer.from(name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(path.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(deflate ? 8 : 0, 10);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(path.length, 28);
    entry.writeUInt32LE(offset, 42);
    parts.push(local, path, body);
    directory.push(entry, path);
    offset += 30 + path.length + body.length;
  }
  const size = directory.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  const all = Buffer.concat([...parts, ...directory, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length) as ArrayBuffer;
}

const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const files = {
  "_rels/.rels": `<Relationships><Relationship Id="r1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  "xl/workbook.xml": `<workbook><sheets><sheet name="일지 &amp; 목록" sheetId="1" r:id="rId1"/><sheet name="숨김" sheetId="2" state="hidden" r:id="rId2"/></sheets></workbook>`,
  "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/worksheet" Target="/xl/worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId4" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
  "xl/sharedStrings.xml": `<sst><si><t>제목</t></si><si><r><t xml:space="preserve">첫 줄_x000D_
</t></r><r><rPr><b/></rPr><t>&gt; 둘째 &lt;줄&gt;</t></r><rPh><t>읽기</t></rPh></si></sst>`,
  "xl/styles.xml": `<styleSheet><numFmts count="2"><numFmt numFmtId="176" formatCode="yyyy&quot;년&quot;\\ m&quot;월&quot;"/><numFmt numFmtId="177" formatCode="[Red]#,##0"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="176"/><xf numFmtId="177"/></cellXfs></styleSheet>`,
  "xl/worksheets/sheet1.xml": `<worksheet><sheetData><row r="2"><c r="A2" t="s"><v>0</v></c><c r="C2" t="s"><v>1</v></c></row><row r="4"><c r="A4" s="1"><v>46014</v></c><c r="B4" s="2"><v>46014.5</v></c><c r="C4" s="3"><v>1.5</v></c><c r="D4" s="1"/><c r="E4" t="str"><f>A1&amp;"x"</f><v>계산</v></c><c r="F4" t="e"><v>#N/A</v></c><c r="AB4" t="inlineStr"><is><t>끝</t></is></c></row><row r="5"/></sheetData></worksheet>`,
  "xl/worksheets/_rels/sheet1.xml.rels": `<Relationships><Relationship Id="r1" Type="${REL}/comments" Target="../comments1.xml"/></Relationships>`,
  "xl/comments1.xml": `<comments><commentList><comment ref="C4"><text><t>메모</t></text></comment></commentList></comments>`,
  "xl/worksheets/sheet2.xml": `<worksheet><sheetData/></worksheet>`,
};

describe("엑셀 파일 읽기", () => {
  it("글자, 날짜, 수식 값, 빈 칸, 숨긴 시트, 메모를 읽는다", async () => {
    for (const deflate of [true, false]) {
      const [first, second] = await readXlsx(makeZip(files, deflate));
      expect(first).toMatchObject({ name: "일지 & 목록", hidden: false, noteCells: ["C4"] });
      expect(first.rows[0]).toEqual({ no: 2, cells: ["제목", "", "첫 줄\n> 둘째 <줄>"] });
      expect(first.rows[1].no).toBe(4);
      expect(first.rows[1].cells.slice(0, 5)).toEqual(["2025-12-23", "2025-12-23 12:00", "1.5", "", "계산"]);
      expect(first.rows[1].cells[27]).toBe("끝");
      expect(first.rows).toHaveLength(2);
      expect(second).toEqual({ name: "숨김", hidden: true, rows: [], noteCells: [] });
    }
  });

  it("읽을 수 없는 파일은 까닭을 알려 준다", async () => {
    const bytes = (...b: number[]) => new Uint8Array([...b, ...Array(40).fill(0)]).buffer as ArrayBuffer;
    await expect(readXlsx(bytes(0xd0, 0xcf))).rejects.toThrow("암호가 걸린 파일");
    await expect(readXlsx(bytes(1, 2))).rejects.toThrow("문서 보안");
    await expect(readXlsx(bytes(0x50, 0x4b))).rejects.toThrow("끝까지 저장되지 않았습니다");
    await expect(readXlsx(makeZip({ "a.txt": "x" }))).rejects.toThrow("통합 문서가 아닙니다");
  });
});
