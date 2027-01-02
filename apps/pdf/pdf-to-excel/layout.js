// All geometry is in the rendered viewport, including page rotation and CropBox.
window.tableLayout = (() => {
  const center = word => (word.left + word.right) / 2;
  function lines(items, viewport) {
    const words = [];
    for (const item of items) {
      if (!item.str?.trim()) continue;
      const [a, , c, d, x, y] = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const size = Math.hypot(c, d);
      const width = item.width * viewport.scale;
      const left = a < 0 ? x - width : x;
      // PDF.js sometimes returns an entire row as a single padded string.
      for (const part of item.str.matchAll(/\S+(?:[^\S\r\n]\S+)*/gu)) {
        words.push({
          left: left + width * part.index / item.str.length,
          right: left + width * (part.index + part[0].length) / item.str.length,
          y: y - size * .34, size, text: part[0], rtl: item.dir === 'rtl'
        });
      }
    }
    const rows = [];
    for (const word of words.sort((a,b) => a.y - b.y)) {
      let row = rows.at(-1);
      if (!row || word.y - row.y > Math.max(2, word.size * .48)) {
        row = {y: word.y, size: word.size, words: []};
        rows.push(row);
      }
      row.words.push(word);
    }
    for (const row of rows) row.words.sort((a,b) => a.left - b.left);
    return rows;
  }

  // Long continuous ink runs give column boundaries even for empty cells.
  function rules(canvas) {
    const {width, height} = canvas;
    const data = canvas.getContext('2d').getImageData(0,0,width,height).data;
    const result = [];
    for (let x = 0; x < width; x++) {
      let start = 0;
      for (let y = 0; y <= height; y++) {
        const i = 4 * (y * width + x);
        if (y < height && Math.min(data[i], data[i+1], data[i+2]) < 218) continue;
        if (y - start >= Math.max(30, height * .035)) {
          result.push({x, top: start, bottom: y});
        }
        start = y + 1;
      }
    }
    return result;
  }

  function inside(page, box) {
    return page.lines.filter(row => row.y >= box.top && row.y <= box.bottom)
      .map(row => ({...row, words: row.words.filter(word =>
        center(word) >= box.left && center(word) <= box.right)}))
      .filter(row => row.words.length);
  }

  function boundaries(page, box, rows) {
    const grid = [];
    for (const rule of page.rules) {
      if (rule.x < box.left || rule.x > box.right ||
          rule.top > rows[0].y || rule.bottom < rows.at(-1).y) continue;
      if (!grid.length || rule.x - grid.at(-1) > 4) grid.push(rule.x);
    }
    const words = rows.flatMap(row => row.words);
    const left = Math.min(...words.map(center));
    const right = Math.max(...words.map(center));
    const internal = grid.filter(x => x > left && x < right);
    if (internal.length && internal.length <= 63) return internal;

    // Find whitespace shared across rows. Score gaps between adjacent words,
    // excluding leading/trailing space so missing cells do not shift a row.
    const votes = new Int32Array(page.width + 2);
    for (const {words, size} of rows) {
      for (let i = 1; i < words.length; i++) {
        const start = Math.ceil(words[i-1].right + size * .32);
        const end = Math.floor(words[i].left - size * .32);
        if (end > start) {
          votes[start]++;
          votes[end]--;
        }
      }
    }
    const cuts = [];
    const threshold = Math.min(rows.length, Math.max(2, Math.ceil(rows.length * .42)));
    let count = 0, start = null, best = 0, peak = 0;
    for (let x = 0; x < votes.length; x++) {
      count += votes[x];
      if (count >= threshold) {
        if (start === null) start = x;
        if (count > best) { best = count; peak = x; }
      } else if (start !== null) {
        const cut = (peak + x) / 2;
        if (x - start > 2 && cuts.length < 63) cuts.push(cut);
        start = null;
        best = 0;
      }
    }
    return cuts;
  }

  function extract(page, box, cuts) {
    const rows = inside(page, box);
    if (!rows.length) return null;
    cuts ??= boundaries(page, box, rows);
    const values = rows.map(row => {
      const cells = Array.from({length:cuts.length + 1}, () => []);
      for (const word of row.words) {
        let index = 0;
        while (index < cuts.length && center(word) >= cuts[index]) index++;
        cells[index].push(word);
      }
      return cells.map(cell => {
        if (cell[0]?.rtl) cell.reverse();
        return cell.map(word => word.text).join(' ');
      });
    });
    return {box, cuts, values, edited:false, included:true};
  }

  function detect(page) {
    const groups = [];
    let group;
    for (const row of page.lines) {
      const spaced = row.words.some((word,i) => i && word.left - row.words[i-1].right > row.size * .65);
      if (!spaced) continue;
      if (!group || row.y - group.at(-1).y > Math.max(row.size * 4, 48)) {
        group = [];
        groups.push(group);
      }
      group.push(row);
    }
    const tables = [];
    for (const group of groups) {
      if (group.length < 2) continue;
      const words = group.flatMap(row => row.words);
      const pad = group[0].size;
      const box = {
        left: Math.max(0, Math.min(...words.map(w => w.left)) - pad),
        right: Math.min(page.width, Math.max(...words.map(w => w.right)) + pad),
        top: Math.max(0, group[0].y - pad * .8),
        bottom: Math.min(page.height, group.at(-1).y + group.at(-1).size * .8)
      };
      const table = extract(page, box);
      if (table?.cuts.length) tables.push(table);
    }
    return tables;
  }
  return {lines, rules, detect, extract};
})();
