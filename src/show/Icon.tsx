const SHAPES = {
  next: 'M5 12h13M12.500 6l6 6-6 6',
  back: 'M19 12H6M11.500 6l-6 6 6 6',
  pause: 'M8.500 6v12M15.500 6v12',
  play: 'M8 5.800v12.400L18 12Z',
  done: 'M5.500 12.500l4.200 4.200 9-9.400',
  close: 'M6.500 6.500l11 11M17.500 6.500l-11 11',
  again: 'M6 12a6.500 6.500 0 1 0 2.200-4.900M8 3.200v4.200h4.200',
}

export function Icon({ name }: { name: keyof typeof SHAPES }) {
  return <svg className={`icon ${name}`} viewBox="0 0 24 24" aria-hidden="true"><path d={SHAPES[name]} /></svg>
}
