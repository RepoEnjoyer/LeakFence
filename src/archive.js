import { inflateRawSync } from "node:zlib";

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_CENTRAL = 0x06054b50;

export class ArchiveError extends Error {
  constructor(message, code = "malformed") {
    super(message);
    this.name = "ArchiveError";
    this.code = code;
  }
}

function findEndOfCentralDirectory(buffer) {
  const minimum = Math.max(0, buffer.length - 65_557);
  for (let offset = buffer.length - 22; offset >= minimum; offset -= 1) {
    if (buffer.readUInt32LE(offset) === END_OF_CENTRAL) return offset;
  }
  throw new ArchiveError("End-of-central-directory record not found");
}

function safeEntryName(name) {
  const normalized = name.replaceAll("\\", "/");
  if (normalized.startsWith("/") || normalized.split("/").includes("..")) return null;
  return normalized;
}

export function inspectZip(buffer, options = {}) {
  const limits = {
    maxEntries: options.maxEntries ?? 500,
    maxEntryBytes: options.maxEntryBytes ?? 5_242_880,
    maxTotalBytes: options.maxTotalBytes ?? 20_971_520,
  };
  const endOffset = findEndOfCentralDirectory(buffer);
  const entryCount = buffer.readUInt16LE(endOffset + 10);
  let centralOffset = buffer.readUInt32LE(endOffset + 16);
  const entries = [];
  const issues = [];
  let totalBytes = 0;

  if (entryCount > limits.maxEntries) {
    throw new ArchiveError(`Archive contains more than ${limits.maxEntries} entries`, "entry-limit");
  }

  for (let index = 0; index < entryCount; index += 1) {
    if (centralOffset + 46 > buffer.length || buffer.readUInt32LE(centralOffset) !== CENTRAL_HEADER) {
      throw new ArchiveError("Malformed central-directory entry");
    }

    const flags = buffer.readUInt16LE(centralOffset + 8);
    const method = buffer.readUInt16LE(centralOffset + 10);
    const compressedSize = buffer.readUInt32LE(centralOffset + 20);
    const uncompressedSize = buffer.readUInt32LE(centralOffset + 24);
    const fileNameLength = buffer.readUInt16LE(centralOffset + 28);
    const extraLength = buffer.readUInt16LE(centralOffset + 30);
    const commentLength = buffer.readUInt16LE(centralOffset + 32);
    const localOffset = buffer.readUInt32LE(centralOffset + 42);
    const nameStart = centralOffset + 46;
    const rawName = buffer.subarray(nameStart, nameStart + fileNameLength).toString("utf8");
    centralOffset = nameStart + fileNameLength + extraLength + commentLength;

    const name = safeEntryName(rawName);
    if (!name) {
      issues.push({ code: "path-traversal" });
      continue;
    }
    if (name.endsWith("/")) continue;
    if ((flags & 1) === 1) {
      issues.push({ code: "encrypted", name });
      continue;
    }
    if (uncompressedSize > limits.maxEntryBytes || totalBytes + uncompressedSize > limits.maxTotalBytes) {
      issues.push({ code: "size-limit", name });
      continue;
    }
    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== LOCAL_HEADER) {
      issues.push({ code: "malformed", name });
      continue;
    }

    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) {
      issues.push({ code: "truncated", name });
      continue;
    }

    try {
      const compressed = buffer.subarray(dataStart, dataEnd);
      let content;
      if (method === 0) {
        content = Buffer.from(compressed);
      } else if (method === 8) {
        content = inflateRawSync(compressed, { maxOutputLength: limits.maxEntryBytes });
      } else {
        issues.push({ code: "unsupported-compression", name });
        continue;
      }
      if (content.length !== uncompressedSize) {
        issues.push({ code: "size-mismatch", name });
        continue;
      }
      if (content.length > limits.maxEntryBytes || totalBytes + content.length > limits.maxTotalBytes) {
        issues.push({ code: "size-limit", name });
        continue;
      }
      totalBytes += content.length;
      entries.push({ name, content });
    } catch {
      issues.push({ code: "decompression-failed", name });
    }
  }

  return { entries, issues, totalBytes };
}

export function isZipLike(filePath, buffer) {
  const extension = filePath.toLocaleLowerCase().split(".").at(-1);
  return ["zip", "docx", "xlsx", "pptx", "odt", "ods", "odp"].includes(extension)
    || (buffer.length >= 4 && buffer.readUInt32LE(0) === LOCAL_HEADER);
}
