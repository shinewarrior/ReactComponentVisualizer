# React Tree View

Shows the render tree of React components as a diagram. Code is analyzed statically in the browser; it is never executed or sent anywhere.

```sh
npm install
npm run dev     # development
npm test        # tests
npm run build   # type check + production build
```

## Structure

- `src/analyzer/parseFile.ts`: Reads a file with Babel and extracts its components, JSX, imports and exports.
- `src/analyzer/project.ts`: Resolves names across files and builds the tree.
- `src/layout.ts`: Positions the nodes.
- `src/i18n.ts`, `src/locales/`: Interface languages (react-i18next). To add a language, put its JSON file in `locales/` and add it to the `LANGUAGES` list in `i18n.ts`.
- `src/components/`: Diagram, source panel and details.

## Limitations

The analysis is static: it cannot know which condition will hold or how many items a list will have, so these are only marked. Components chosen at runtime (`const Tag = map[type]`) and those whose source is not in the loaded files appear as "external components". The only import aliases recognized are `@/` and `~/`.
