# gbox_web

Designs 3D printable gearboxes in the browser: tooth counts, strength, heat, and STL
files for every part. The first type is the split ring (compound planetary): sun 1
drives planet P1 inside a fixed ring 1, and each P1 is joined to a planet P2 that
drives ring 2.

## Use it

Open `index.html` and press Open designer. The designer opens in a pop up over the
page. On GitHub Pages: https://simleek.github.io/gbox_web/

## Develop

```
npm install
npm run lint
npm test
npm run stamp   # after changing a script
```

## Docs

See [docs/](docs/README.md): files, running, gear math, carriers, parts and physics test.
