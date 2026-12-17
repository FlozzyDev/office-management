// RFC 4180 CSV: comma separated, fields optionally wrapped in double quotes,
// a quote inside a quoted field written twice, CRLF or LF line ends, line
// breaks allowed inside quoted fields. A leading byte order mark is ignored.

export class CsvError extends Error {
	constructor(
		message: string,
		readonly line: number,
	) {
		super(message);
	}
}

export interface CsvRecord {
	/** 1-based line where the record starts. */
	line: number;
	cells: string[];
}

export function parseCsv(text: string): CsvRecord[] {
	const records: CsvRecord[] = [];
	const n = text.length;
	let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
	let line = 1;
	let recordLine = 1;
	let cells: string[] = [];
	let cell = "";
	// Whether the current record holds anything, so blank lines are skipped.
	let started = false;

	const endRecord = () => {
		if (started) {
			cells.push(cell);
			records.push({ line: recordLine, cells });
		}
		cells = [];
		cell = "";
		started = false;
		recordLine = line;
	};

	while (i < n) {
		const ch = text[i];
		if (ch === '"') {
			if (cell.length > 0) throw new CsvError("Quote inside an unquoted field", line);
			started = true;
			i++;
			let closed = false;
			while (i < n) {
				const q = text[i];
				if (q === '"') {
					if (text[i + 1] === '"') {
						cell += '"';
						i += 2;
						continue;
					}
					closed = true;
					i++;
					break;
				}
				if (q === "\n") line++;
				cell += q;
				i++;
			}
			if (!closed) throw new CsvError("Unclosed quoted field", recordLine);
			const next = text[i];
			if (i < n && next !== "," && next !== "\n" && next !== "\r")
				throw new CsvError("Text after a closing quote", line);
			continue;
		}
		if (ch === ",") {
			started = true;
			cells.push(cell);
			cell = "";
			i++;
			continue;
		}
		if (ch === "\n" || ch === "\r") {
			if (ch === "\r" && text[i + 1] === "\n") i++;
			i++;
			line++;
			endRecord();
			continue;
		}
		started = true;
		cell += ch;
		i++;
	}
	endRecord();
	return records;
}

export function csvCell(value: string): string {
	return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function toCsv(rows: string[][]): string {
	return `${rows.map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
