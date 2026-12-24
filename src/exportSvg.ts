const STYLE_PROPS = [
  'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'font-family', 'font-size', 'font-weight', 'text-anchor',
  'dominant-baseline',
]

/** Ekrandaki diyagramı, stilleri gömülü tek bir SVG dosyası olarak indirir. */
export function downloadSvg(content: SVGGElement, width: number, height: number, name: string): void {
  const pad = 32
  const copy = content.cloneNode(true) as SVGGElement
  const from = content.querySelectorAll('*')
  // Seçim çerçevesi çıktıya girmesin.
  const selected = content.querySelector('.selected')
  selected?.classList.remove('selected')
  copy.querySelectorAll('*').forEach((el, i) => {
    const style = getComputedStyle(from[i])
    el.setAttribute('style', STYLE_PROPS.map((p) => `${p}:${style.getPropertyValue(p)}`).join(';'))
    for (const attr of ['class', 'role', 'tabindex', 'aria-label', 'aria-pressed', 'aria-expanded']) el.removeAttribute(attr)
  })
  selected?.classList.add('selected')
  copy.setAttribute('transform', `translate(${pad} ${pad})`)

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const [w, h] = [Math.ceil(width + pad * 2), Math.ceil(height + pad * 2)]
  svg.setAttribute('width', String(w))
  svg.setAttribute('height', String(h))
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
  const background = document.createElementNS(svg.namespaceURI, 'rect')
  background.setAttribute('width', '100%')
  background.setAttribute('height', '100%')
  background.setAttribute('fill', getComputedStyle(content.ownerSVGElement!).backgroundColor)
  svg.append(background, copy)

  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${name}-tree.svg`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
