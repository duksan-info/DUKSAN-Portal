import json
import re
import sys
from pathlib import Path
import openpyxl


def cell_str(val):
    if val is None:
        return ""
    if hasattr(val, "isoformat"):
        return val.isoformat()[:10]
    s = str(val).replace("\r\n", "\n").replace("\r", "\n").strip()
    if s == "\xa0":
        return ""
    return s.replace("\xa0", " ").strip()


def extract_raw_docs(raw_xlsx_path: Path):
    wb = openpyxl.load_workbook(raw_xlsx_path, data_only=True)
    docs_by_no = {}

    # 1. Read 문서목록 for base index
    idx_ws = wb["문서목록"]
    for r in range(11, idx_ws.max_row + 1):
        no_val = idx_ws.cell(r, 2).value
        if no_val is None:
            continue
        try:
            doc_no = int(no_val)
        except Exception:
            continue
        doc_id = f"DOC-{doc_no:03d}"
        docs_by_no[doc_no] = {
            "docId": doc_id,
            "docNo": doc_no,
            "category": cell_str(idx_ws.cell(r, 3).value),
            "title": cell_str(idx_ws.cell(r, 4).value),
            "regDate": cell_str(idx_ws.cell(r, 5).value),
            "version": cell_str(idx_ws.cell(r, 6).value),
            "tableCount": int(idx_ws.cell(r, 7).value or 0),
            "attachmentCount": int(idx_ws.cell(r, 8).value or 0),
            "sheetName": cell_str(idx_ws.cell(r, 9).value),
            "author": "",
            "retention": "",
            "officialDocNo": "",
            "summary": "",
            "fullBody": "",
            "rawTables": [],
            "htmlSource": "",
            "webUrl": "",
        }

    # 2. Read each individual sheet
    for sheet_name in wb.sheetnames[1:]:
        m = re.match(r"^(\d{2})\s", sheet_name)
        if not m:
            continue
        doc_no = int(m.group(1))
        doc = docs_by_no.get(doc_no)
        if not doc:
            continue

        ws = wb[sheet_name]
        doc["sheetName"] = sheet_name

        # Metadata rows (R5~R9)
        meta_line = cell_str(ws.cell(5, 3).value)
        if meta_line:
            parts = [p.strip() for p in meta_line.split("/")]
            if len(parts) >= 2:
                doc["author"] = parts[1]
            for p in parts:
                if p.startswith("등록일"):
                    doc["regDate"] = p.replace("등록일", "").strip()
                elif p.startswith("VER"):
                    doc["version"] = p.strip()
                elif p.startswith("보존연한"):
                    doc["retention"] = p.replace("보존연한", "").strip()
                elif p.startswith("문서번호"):
                    doc["officialDocNo"] = p.replace("문서번호", "").strip()

        desc_line = cell_str(ws.cell(6, 3).value)
        if desc_line:
            doc["summary"] = desc_line

        for c in range(1, 8):
            hl = ws.cell(9, c).hyperlink
            if hl and hl.target and str(hl.target).startswith("http"):
                doc["webUrl"] = str(hl.target)
                break

        # Parse sections marked by 'x' in col 1
        sections = []
        current = None
        for r in range(10, ws.max_row + 1):
            marker = cell_str(ws.cell(r, 1).value).lower()
            if marker == "x":
                sec_name = cell_str(ws.cell(r, 2).value)
                current = {"name": sec_name, "rows": []}
                sections.append(current)
                continue
            if current is None:
                continue
            row_vals = [cell_str(ws.cell(r, c).value) for c in range(2, ws.max_column + 1)]
            # trim trailing empty cells
            while row_vals and row_vals[-1] == "":
                row_vals.pop()
            if not row_vals:
                continue
            current["rows"].append(row_vals)

        body_lines = []
        raw_tables = []
        html_lines_map = {}
        html_order = []

        for sec in sections:
            sname = sec["name"]
            if sname == "본문":
                for rv in sec["rows"]:
                    line = " | ".join([x for x in rv if x])
                    if line:
                        body_lines.append(line)
            elif sname.startswith("본문 표"):
                # Keep table rows (trim fully empty rows)
                cleaned_rows = [rv for rv in sec["rows"] if any(x != "" for x in rv)]
                if cleaned_rows:
                    max_cols = max(len(rv) for rv in cleaned_rows)
                    padded = [rv + [""] * (max_cols - len(rv)) for rv in cleaned_rows]
                    raw_tables.append({"title": sname, "rows": padded})
            elif "HTML" in sname.upper():
                for rv in sec["rows"]:
                    if len(rv) >= 2 and rv[0] == "원문 줄":
                        continue
                    line_no = rv[0]
                    code_chunk = rv[1] if len(rv) >= 2 else ""
                    if line_no not in html_lines_map:
                        html_lines_map[line_no] = []
                        html_order.append(line_no)
                    html_lines_map[line_no].append(code_chunk)
            elif sname == "본문 이미지":
                for rv in sec["rows"]:
                    body_lines.append("[이미지] " + " ".join(rv))

        doc["fullBody"] = "\n".join(body_lines)
        doc["rawTables"] = raw_tables
        if html_order:
            doc["htmlSource"] = "\n".join("".join(html_lines_map[ln]) for ln in html_order)

    return {d["docId"]: d for d in docs_by_no.values()}


SHEET_CONFIG = [
    ("공인IP_서버", "PUBLIC_IP", "지역", "서버명", "공인IP 원문", "서버명"),
    ("전화번호", "PHONE", "부서", "원문 상태", "내선", "이름"),
    ("IP_배정", "IP_ASSIGN", "구분", "공장 또는 건물", "IP 또는 끝자리", "이름"),
    ("라이선스", "LICENSE", "구분", "유형", "제품키 또는 시리얼", "제품 또는 라이선스"),
    ("라이선스_대조", "LICENSE_COMPARE", "개별 문서", "문서ID", "관리ID", "원문 상세"),
    ("구매주문", "PURCHASE_ORDER", "주문번호", "부품번호", "주문번호", "제품명"),
    ("제조사_계정", "VENDOR_ACCOUNT", "제조사", "비고", "ID", "사용프로그램"),
    ("네트워크장비", "NETWORK_DEVICE", "사업장", "기능", "관리번호", "모델명"),
    ("프린터", "PRINTER", "사업장", "부서", "관리번호", "제품명"),
    ("PC_프로그램", "PC_SOFTWARE", "팀", "OS", "PC명", "이름"),
    ("모바일기기", "MOBILE_DEVICE", "워크센터", "기기", "사번", "이름"),
    ("계약관리", "CONTRACT", "계약상대방", "갱신방식", "계약번호", "계약명"),
    ("자료목록", "ATTACHMENT", "유형", "문서ID", "자료ID", "파일명"),
]


def extract_managed_workbook(managed_xlsx_path: Path, raw_docs_map: dict):
    wb = openpyxl.load_workbook(managed_xlsx_path, data_only=True)

    # 1. Merge 문서_매뉴얼 sheet into raw_docs_map
    ws_doc = wb["문서_매뉴얼"]
    doc_headers = [cell_str(ws_doc.cell(8, c).value) for c in range(2, ws_doc.max_column + 1)]
    documents = []
    seen_doc_ids = set()

    for r in range(9, ws_doc.max_row + 1):
        doc_id = cell_str(ws_doc.cell(r, 2).value)
        if not doc_id:
            continue
        seen_doc_ids.add(doc_id)
        row_map = {}
        web_url = ""
        for idx, h in enumerate(doc_headers):
            if not h:
                continue
            cell = ws_doc.cell(r, idx + 2)
            row_map[h] = cell_str(cell.value)
            if h == "웹 원문" and cell.hyperlink and cell.hyperlink.target:
                web_url = str(cell.hyperlink.target)

        raw = raw_docs_map.get(doc_id, {})
        excerpt = row_map.get("본문 발췌 또는 설명", "")
        summary = raw.get("summary") or excerpt
        if raw.get("summary") and excerpt and excerpt not in raw.get("summary"):
            summary = raw["summary"]

        m_no = re.search(r"(\d+)$", doc_id)
        doc_no = raw.get("docNo") or (int(m_no.group(1)) if m_no else len(documents) + 1)

        documents.append({
            "docId": doc_id,
            "docNo": doc_no,
            "category": row_map.get("분류") or raw.get("category") or "기타",
            "title": row_map.get("제목") or raw.get("title") or doc_id,
            "author": raw.get("author", ""),
            "regDate": raw.get("regDate", ""),
            "version": raw.get("version", ""),
            "retention": raw.get("retention", ""),
            "officialDocNo": raw.get("officialDocNo", ""),
            "summary": summary,
            "fullBody": raw.get("fullBody") or excerpt,
            "rawTablesJson": json.dumps(raw.get("rawTables", []), ensure_ascii=False),
            "htmlSource": raw.get("htmlSource", ""),
            "tableCount": raw.get("tableCount", len(raw.get("rawTables", []))),
            "attachmentCount": raw.get("attachmentCount", 0),
            "status": row_map.get("관리상태") or "미확인",
            "ownerName": row_map.get("담당자", ""),
            "checkedAt": row_map.get("확인일", ""),
            "webUrl": web_url or raw.get("webUrl", ""),
            "sheetName": raw.get("sheetName", ""),
        })

    # 2. Extract 13 ledger sheets
    ledger_items = []
    for sheet_name, sheet_key, cat_col, sub_col, pk_col, title_col in SHEET_CONFIG:
        ws = wb[sheet_name]
        headers = []
        for c in range(2, ws.max_column + 1):
            h = cell_str(ws.cell(8, c).value)
            if h:
                headers.append((c, h))

        sort_idx = 0
        for r in range(9, ws.max_row + 1):
            id_val = cell_str(ws.cell(r, 2).value)
            if not id_val:
                continue
            sort_idx += 1
            fields = {}
            source_url = ""
            for col_idx, h in headers:
                cell = ws.cell(r, col_idx)
                val = cell_str(cell.value)
                if h in ("원문 링크", "파일 링크"):
                    if cell.hyperlink and cell.hyperlink.target:
                        source_url = str(cell.hyperlink.target)
                    continue
                if h in ("관리ID", "자료ID", "관리상태", "담당자", "확인일", "문서ID", "원문 위치"):
                    fields[h] = val
                else:
                    fields[h] = val

            doc_id = fields.get("문서ID", "")
            # If source_url is a relative link to xlsx, prefer the doc's webUrl
            if (not source_url or not source_url.startswith("http")) and doc_id in raw_docs_map:
                source_url = raw_docs_map[doc_id].get("webUrl", "")

            status = fields.get("관리상태") or "미확인"
            owner_name = fields.get("담당자", "")
            checked_at = fields.get("확인일", "")
            source_location = fields.get("원문 위치", "")
            remark = fields.get("비고") or fields.get("기타") or ""

            # Build smart primaryKey & title
            primary_key = fields.get(pk_col, "")
            title = fields.get(title_col, "")
            if sheet_key == "IP_ASSIGN":
                gw = fields.get("Gateway 원문", "")
                ip_end = fields.get("IP 또는 끝자리", "")
                primary_key = f"{gw}.{ip_end}" if gw and ip_end else (ip_end or gw)
                title = fields.get("이름") or fields.get("장비명") or fields.get("Hostname") or ""
            elif sheet_key == "PUBLIC_IP":
                primary_key = fields.get("공인IP 원문") or fields.get("내부IP 원문") or id_val
                title = fields.get("서버명") or fields.get("비고") or primary_key
            elif sheet_key == "LICENSE_COMPARE":
                title = (fields.get("원문 상세", ""))[:400]
            elif sheet_key == "PRINTER":
                ip_end = fields.get("IP 끝자리", "")
                primary_key = f"192.168.100.{ip_end}" if ip_end and ip_end.isdigit() else (ip_end or fields.get("관리번호", ""))
                maker = fields.get("메이커", "")
                model = fields.get("제품명", "")
                title = f"{maker} {model}".strip() or fields.get("관리번호", "")
            elif sheet_key == "NETWORK_DEVICE":
                maker = fields.get("메이커", "")
                model = fields.get("모델명", "")
                title = f"{maker} {model}".strip() or fields.get("기능", "")

            # Clean meta keys from fieldsJson? Keep all domain fields so UI renders cleanly
            meta_skip = {"관리ID", "자료ID", "관리상태", "담당자", "확인일", "문서ID", "원문 위치"}
            domain_fields = {k: v for k, v in fields.items() if k not in meta_skip}

            search_parts = [id_val, doc_id, status, owner_name] + [str(v) for v in domain_fields.values() if v]
            search_text = " ".join(search_parts)

            ledger_items.append({
                "id": id_val,
                "sheetKey": sheet_key,
                "sortOrder": sort_idx,
                "category": (fields.get(cat_col, "") or "")[:200],
                "subCategory": (fields.get(sub_col, "") or "")[:200],
                "primaryKey": (primary_key or id_val)[:300],
                "title": (title or primary_key or id_val)[:500],
                "status": status[:50],
                "ownerName": owner_name[:100],
                "checkedAt": checked_at[:30],
                "docId": doc_id[:30],
                "sourceLocation": source_location[:200],
                "sourceUrl": source_url[:1000],
                "fieldsJson": json.dumps(domain_fields, ensure_ascii=False),
                "searchText": search_text,
                "remark": remark[:1000],
            })

    return documents, ledger_items


def main():
    base_dir = Path(sys.argv[1])
    out_json = Path(sys.argv[2])

    managed_path = base_dir / "덕산_관리용_통합본.xlsx"
    raw_path = base_dir / "덕산_전체문서_정리.xlsx"

    print(f"Reading raw docs: {raw_path}")
    raw_docs_map = extract_raw_docs(raw_path)
    print(f"  -> Parsed {len(raw_docs_map)} raw documents")

    print(f"Reading managed workbook: {managed_path}")
    documents, ledger_items = extract_managed_workbook(managed_path, raw_docs_map)
    print(f"  -> Documents: {len(documents)}, Ledger items: {len(ledger_items)}")

    by_sheet = {}
    for it in ledger_items:
        by_sheet[it["sheetKey"]] = by_sheet.get(it["sheetKey"], 0) + 1
    for k, v in by_sheet.items():
        print(f"     - {k}: {v}")

    out_json.parent.mkdir(parents=True, exist_ok=True)
    with out_json.open("w", encoding="utf-8") as f:
        json.dump(
            {"documents": documents, "ledgerItems": ledger_items},
            f,
            ensure_ascii=False,
        )
    print(f"Saved JSON bundle to {out_json}")


if __name__ == "__main__":
    main()
