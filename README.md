# React Ağaç Görünümü

React bileşenlerinin render ağacını diyagram olarak gösterir. Kod tarayıcıda statik olarak analiz edilir; çalıştırılmaz ve hiçbir yere gönderilmez.

```sh
npm install
npm run dev     # geliştirme
npm test        # testler
npm run build   # tip kontrolü + üretim derlemesi
```

## Yapı

- `src/analyzer/parseFile.ts`: Bir dosyayı Babel ile okur; bileşenleri, JSX'i, import/export'ları çıkarır.
- `src/analyzer/project.ts`: İsimleri dosyalar arasında çözer ve ağacı kurar.
- `src/layout.ts`: Düğümleri yerleştirir.
- `src/i18n.ts`, `src/locales/`: Arayüz dilleri (react-i18next). Yeni dil için `locales/` altına JSON dosyasını ekle ve `i18n.ts` içindeki `LANGUAGES` listesine yaz.
- `src/components/`: Diyagram, kaynak paneli ve ayrıntılar.

## Sınırlar

Analiz statiktir: hangi koşulun gerçekleşeceği ya da listede kaç öğe olacağı bilinmez, yalnızca işaretlenir. Çalışma anında seçilen bileşenler (`const Tag = map[type]`) ve yüklenen dosyalarda kaynağı bulunmayanlar "dış bileşen" olarak görünür. Import takma adlarından yalnızca `@/` ve `~/` tanınır.
