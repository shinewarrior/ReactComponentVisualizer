# React Component Visualizer

Shows the render tree of React components as a diagram. Code is analyzed statically on your computer; it is never executed or sent anywhere.

## Usage

Run it in your React project (Node.js 22 or later):

```sh
npx react-component-visualizer src                      # a folder
npx react-component-visualizer src/components/Cart.tsx  # start from one component
```

The diagram opens in your browser. Refresh the page after changing code, and press Ctrl+C in the terminal to stop.

| Option | Description |
| --- | --- |
| `-p, --port <port>` | Port to use (default: 4870, or the next free one) |
| `--no-open` | Do not open the browser |
| `-h, --help` | Show help |
| `-v, --version` | Show the version |

## Development

```sh
npm install
npm run dev     # development
npm test        # tests
npm run build   # type check + production build
npm run preview # run the built CLI on this project
```

### Releasing

```sh
npm version patch      # or minor / major; commits and tags the new version
git push --follow-tags # GitHub Actions publishes the tag to npm
```

## Structure

- `cli/`: The command line tool; reads the files and serves the app on localhost.
- `src/analyzer/parseFile.ts`: Reads a file with Babel and extracts its components, JSX, imports and exports.
- `src/analyzer/project.ts`: Resolves names across files and builds the tree.
- `src/layout.ts`: Positions the nodes.
- `src/i18n.ts`, `src/locales/`: Interface languages (react-i18next). To add a language, put its JSON file in `locales/` and add it to the `LANGUAGES` list in `i18n.ts`.
- `src/components/`: Diagram, source panel and details.

## Limitations

The analysis is static: it cannot know which condition will hold or how many items a list will have, so these are only marked. Components chosen at runtime (`const Tag = map[type]`) and those whose source is not in the loaded files appear as "external components". The only import aliases recognized are `@/` and `~/`.

## License

[MIT](LICENSE)
