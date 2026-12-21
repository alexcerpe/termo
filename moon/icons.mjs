const paths={
  chart:'M3 3v18h18M7 15l4-5 3 3 7-8M16 5h5v5',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  map:'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17M15 5v17',
  select:'M8 3H4a1 1 0 0 0-1 1v4m9-5h2m4 0h2a1 1 0 0 1 1 1v4M3 12v2m0 4v2a1 1 0 0 0 1 1h4m3-10 10 4-4 2-2 4z',
  split:'M3 12h7l5-6h6m-4-4 4 4-4 4M10 12l5 6h6m-4-4 4 4-4 4',
  merge:'M3 6h5l6 6h7m-4-4 4 4-4 4M3 18h5l6-6',
  down:'M6 9l6 6 6-6',right:'M9 6l6 6-6 6',left:'M15 6l-6 6 6 6',
  cloud:'M6 18a4.5 4.5 0 0 1-.7-9 7 7 0 0 1 13.5 1 4.1 4.1 0 0 1-.9 8M9 14l2.5 2.5L16 12',
  undo:'M9 5 3 11l6 6M4 11h10a7 7 0 0 1 7 7v1',
  redo:'M15 5l6 6-6 6m5-6H10a7 7 0 0 0-7 7v1',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  share:'M9 11l7-4m-7 6 7 4M9 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0m12-7a3 3 0 1 1-6 0 3 3 0 0 1 6 0m0 14a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  sidebar:'M3 5a1 1 0 0 1 1-1h16q1 0 1 1v14q0 1-1 1H4q-1 0-1-1ZM9 4v16',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 0 1 6 0c0 2-3 2.5-3 5m0 3v.1',
  layout:'M2 8h7v7H2zM15 3h7v6h-7zM15 15h7v6h-7zM9 12h3V6h3m-3 6v6h3',
  settings:'M3 7h4m5 0h9M3 17h10m5 0h3M12 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0m6 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  minus:'M5 12h14',plus:'M5 12h14M12 5v14', close:'M6 6l12 12M18 6 6 18',
  fit:'M3 9V4q0-1 1-1h5m6 0h5q1 0 1 1v5M3 15v5q0 1 1 1h5m6 0h5q1 0 1-1v-5M9 9h6v6H9z',
  full:'M3 9V3h6m12 6V3h-6M3 15v6h6m6 0h6v-6',
  belt:'M6 13h12a4 4 0 0 1 0 8H6a4 4 0 0 1 0-8ZM6 17h.1M12 17h.1M18 17h.1M5 10V4h6v6M14 10V2h5v8',
  dust:'M2 18q4-1 6-6l4-5 4 3 3 6 3 2v1H2zM5 7h.1M9 3h.1M19 5h.1M10 15l2-3',
  box:'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
  trend:'M2 18l7-7 4 4 9-10m-7 0h7v7',
  power:'M14 2 4 14h7l-1 8 10-12h-7z',
  copy:'M9 9h12v12H9zM5 15H3V3h12v2',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  flip:'M3 8h18l-4-4M21 16H3l4 4',
  check:'M4 12l5 5 11-11', download:'M4 16v5h16v-5M12 3v12l5-5m-5 5-5-5',
  upload:'M4 16v5h16v-5M12 15V3L7 8m5-5 5 5',
  link:'M10 6l2-2a5.6 5.6 0 0 1 8 8l-2 2M6 10l-2 2a5.6 5.6 0 0 0 8 8l2-2M9 15l6-6',
  alert:'M12 3 2 21h20zM12 9v5M12 17v.1',
  edit:'m16 4 4 4M4 16l13-13q1-1 2 0l2 2q1 1 0 2L8 20l-5 1z',
  save:'M3 3h14l4 4v14H3zM8 3v6h8V3M7 21v-8h10v8'
}
export function icon(k){
  const dots=k==='grip'?[5,12,19].flatMap(y=>[9,15].map(x=>[x,y])):[[5,12],[12,12],[19,12]]
  return '<svg aria-hidden="true" class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">'+(paths[k]?'<path d="'+paths[k]+'"/>':dots.map(([x,y])=>'<circle fill="currentColor" stroke="none" cx="'+x+'" cy="'+y+'" r="1.65"/>').join(''))+'</svg>'
}
