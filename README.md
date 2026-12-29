# gbox_web

Designs 3D printable gearboxes in the browser: tooth counts, strength, heat, and STL
files for every part. Three gearbox types and a first joint so far:

- Split ring (compound planetary): sun 1 drives planet P1 inside a fixed ring 1, and each
  P1 is joined to a planet P2 that drives ring 2. High ratios in one box.
- Planetary: one stage of sun, planets and ring, about 3:1 to 10:1. Housing and STL files
  for sun in, ring held, carrier out for now.
- Bevel: straight bevel gears on shafts at any angle from 10 to 170 deg, as a pair, or at
  90 deg as a box of four (two idlers, like a car differential) that splits the load and
  cancels the side loads. A screwed box housing, shaft in, shaft out, or a pulley: the
  wire wraps the output shaft in a walled room and leaves by the top, bottom or front.
  An elastomer sleeve on the output gear's teeth, with a lip over its back face.
- Oval joint: an oval head on a tube end in an oval socket, two ways to turn (flex
  and side), held in by flex ties and turned by pull lines, each with screw or tie-in
  anchors cut into each part's side, or a screwed-on elastomer sleeve. Checks the lines' torque and speed at every angle, the ties' pull back to centre,
  hold, twist and pitting under your push, pull, twist and torque (by default a human wrist's,
  scaled to its size), with an optional Pebax, nylon or PTFE cap. The oval end, the cords or
  sleeve and the lines size themselves to those loads.

## Use it

Open `index.html` and press Open designer on a card. The designer opens in a pop up over the
page. On GitHub Pages: https://simleek.github.io/gbox_web/

## Develop

```
npm install
npm run lint
npm test
npm run stamp   # after changing a script
npm run perf    # dev only: page timings (docs/running.md has the rest)
```

## Docs

See [docs/](docs/README.md): files, running, gear math, carriers, parts and physics test.
