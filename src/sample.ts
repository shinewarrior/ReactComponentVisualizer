import type { SourceFile } from './analyzer/types'

export const SAMPLE: SourceFile[] = [
  {
    path: 'src/App.tsx',
    code: `import { useState } from 'react'
import { Layout } from './Layout'
import { ProductList } from './ProductList'
import { Cart } from './Cart'
import { ThemeProvider } from 'some-ui-kit'

export default function App() {
  const [cartOpen, setCartOpen] = useState(false)

  return (
    <ThemeProvider>
      <Layout sidebar={<Filters />}>
        <ProductList onSelect={() => setCartOpen(true)} />
        {cartOpen && <Cart />}
      </Layout>
    </ThemeProvider>
  )
}

function Filters() {
  return (
    <form>
      <SearchBox placeholder="Search products" />
      <button type="submit">Filter</button>
    </form>
  )
}

function SearchBox({ placeholder }: { placeholder: string }) {
  const [query, setQuery] = useState('')
  return <input value={query} placeholder={placeholder} onChange={(e) => setQuery(e.target.value)} />
}
`,
  },
  {
    path: 'src/Layout.tsx',
    code: `import type { ReactNode } from 'react'

interface LayoutProps {
  sidebar: ReactNode
  children: ReactNode
}

export function Layout({ sidebar, children }: LayoutProps) {
  return (
    <div className="layout">
      <Header />
      <aside>{sidebar}</aside>
      <main>{children}</main>
    </div>
  )
}

const Header = () => (
  <header>
    <Logo />
    <nav>Store</nav>
  </header>
)

const Logo = () => <svg viewBox="0 0 10 10" />
`,
  },
  {
    path: 'src/ProductList.tsx',
    code: `import { memo } from 'react'
import { useProducts } from './useProducts'

export function ProductList({ onSelect }: { onSelect: (id: string) => void }) {
  const { products, loading } = useProducts()
  if (loading) return <Spinner />

  return (
    <ul>
      {products.map((p) => (
        <li key={p.id}>
          <ProductCard product={p} onSelect={onSelect} />
        </li>
      ))}
    </ul>
  )
}

const ProductCard = memo(function ProductCard({ product, onSelect }) {
  return (
    <article onClick={() => onSelect(product.id)}>
      <h3>{product.name}</h3>
      <Price value={product.price} />
      {product.isNew ? <Badge>New</Badge> : null}
    </article>
  )
})

export const Price = ({ value }: { value: number }) => <strong>{value} ₺</strong>
const Badge = ({ children }) => <span className="badge">{children}</span>
const Spinner = () => <div role="status">Loading</div>
`,
  },
  {
    path: 'src/Cart.tsx',
    code: `import { Price } from './ProductList'
import { useCart } from './useCart'

export function Cart() {
  const { items, total } = useCart()
  return (
    <section>
      {items.map((item) => <CartRow key={item.id} item={item} />)}
      <Price value={total} />
    </section>
  )
}

function CartRow({ item }) {
  return <div>{item.name} <Price value={item.price} /></div>
}
`,
  },
]
