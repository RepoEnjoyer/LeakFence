export function normalizePath(value) {
  return String(value).replaceAll("\\", "/").replace(/^\.\//u, "");
}

function escapeRegex(character) {
  return /[\\^$+?.()|{}[\]]/u.test(character) ? `\\${character}` : character;
}

export function globToRegExp(pattern) {
  const source = normalizePath(pattern);
  let expression = "^";

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === "*") {
      const isDouble = source[index + 1] === "*";
      if (isDouble) {
        const followedBySlash = source[index + 2] === "/";
        expression += followedBySlash ? "(?:.*/)?" : ".*";
        index += followedBySlash ? 2 : 1;
      } else {
        expression += "[^/]*";
      }
    } else if (character === "?") {
      expression += "[^/]";
    } else {
      expression += escapeRegex(character);
    }
  }

  expression += "$";
  return new RegExp(expression, "u");
}

export function matchesGlob(filePath, pattern) {
  return globToRegExp(pattern).test(normalizePath(filePath));
}

export function matchesAnyGlob(filePath, patterns = []) {
  return patterns.some((pattern) => matchesGlob(filePath, pattern));
}
