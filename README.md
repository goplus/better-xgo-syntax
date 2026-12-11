# XGo syntax highlighting

Use [`syntaxes/xgo.tmLanguage.json`](syntaxes/xgo.tmLanguage.json) with the
`source.xgo` scope for `.xgo` files. The grammar comes from
[`goplus/xgo-tmLanguage` revision `3346f67`](https://github.com/goplus/xgo-tmLanguage/commit/3346f6786a3a31a5e8da84350e0398b2adbc9865).
The same JSON is available at [`export/generated.tmLanguage.json`](export/generated.tmLanguage.json).
Consumers of that path should request `source.xgo`. The VS Code extension
registers XGo under the `gop` language ID used by `goplus/vscode-xgo`.

Edit the grammar in `syntaxes/` and run `npm run build` to refresh the export.
Use Node.js 20 or later to run the scope tests from the repository root.

```sh
npm install --prefix tests --no-package-lock --ignore-scripts
npm test
```

With XGo v1.8.0 on your path, `npm run test:examples` checks the bundled XGo demos.
Original XGo contributions use the [Apache License 2.0](LICENSES/Apache-2.0.txt).
The [third-party notices](THIRD_PARTY_NOTICES.md) cover the adapted grammar rules.
The [MIT license](LICENSE) covers the original Go extension described below.

### Like this extension?
You'll probably like this as well: [The Better Syntax Megapack](https://marketplace.visualstudio.com/items?itemName=jeff-hykin.better-syntax)

# What does this do?
This will get you the bleeding-edge syntax highlighting for Go. Which means your theme will be able to color your code better.

NOTE: The default VS Code theme does not color much. Switch to the Dark+ theme (installed by default) or use a theme like one of the following to benefit from the changes:
- [XD Theme](https://marketplace.visualstudio.com/items?itemName=jeff-hykin.xd-theme)
- [Noctis](https://marketplace.visualstudio.com/items?itemName=liviuschera.noctis)
- [Kary Pro Colors](https://marketplace.visualstudio.com/items?itemName=karyfoundation.theme-karyfoundation-themes)
- [Material Theme](https://marketplace.visualstudio.com/items?itemName=Equinusocio.vsc-material-theme)
- [One Monokai Theme](https://marketplace.visualstudio.com/items?itemName=azemoh.one-monokai)
- [Winteriscoming](https://marketplace.visualstudio.com/items?itemName=johnpapa.winteriscoming)
- [Popping and Locking](https://marketplace.visualstudio.com/items?itemName=hedinne.popping-and-locking-vscode)
- [Syntax Highlight Theme](https://marketplace.visualstudio.com/items?itemName=peaceshi.syntax-highlight)
- [Default Theme Enhanced](https://marketplace.visualstudio.com/items?itemName=ms-vscode.cpptools-themes)

## How do I use it?
Just install the VS Code extension and the changes will automatically be applied to all relevent files.

<!-- # Before and After (Material Theme)
Before                     | After 
:-------------------------:|:-------------------------:
![material_before](https://user-images.githubusercontent.com/17692058/59826753-83abd080-92fc-11e9-9dfb-d891da55cd13.png) | ![material_after](https://user-images.githubusercontent.com/17692058/59826766-8ad2de80-92fc-11e9-9bd6-3496ed5c917b.png) -->

## Contributing to the Go grammar
If you'd like to help improve the syntax, take a look at `main/main.rb`. And make sure to take a look at `documentation/CONTRIBUTING.md` to get a better idea of how code works.
