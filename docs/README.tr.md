# FlowProof by TosunDebug — Türkçe kullanım rehberi

Playwright kullanıcı akışları için sözleşme kanıtı.

FlowProof, testte tanımladığınız bir işlemin bütün zorunlu adım ve doğrulamalarının aynı Playwright test denemesinde tamamlandığını denetler. Örneğin kaydetme işleminde API durum kodunu, API'nin iş sonucunu, arayüz geri bildirimini ve sayfa yenilendikten sonra verinin hâlâ bulunduğunu ayrı ayrı zorunlu kılabilirsiniz.

**Yayın durumu: yayımlandı.** [`@tosundebug/flowproof@0.1.0`](https://www.npmjs.com/package/@tosundebug/flowproof/v/0.1.0) npm'de kullanılabilir. Doğrulama sonuçları ve kapsamları için [v0.1.0 sürüm notlarına](https://github.com/TosunDebug/flowproof/releases/tag/v0.1.0) bakın. Scope içermeyen `flowproof` npm paketi başka bir projedir.

[English README](../README.md) · [Desteklenmeyen davranışlar](NOT_SUPPORTED.md) · [Katkı](../CONTRIBUTING.md) · [Güvenlik](../SECURITY.md) · [Değişiklik kaydı](../CHANGELOG.md)

## Başarılı sonuç neyi kanıtlar?

Doğru davranışın tanımını siz verirsiniz. FlowProof, adlandırılmış check içinde gerçek Playwright beklentilerinin çalışmasını ister ve oluşan kanıtı manifestteki zorunluluklarla karşılaştırır.

Doğrulanmış sonuç için aynı tamamlanmış ve gerçekten başarılı test denemesinde bütün gerekli adımlar ile assertion'lar bulunmalıdır. Başka testlerin, önceki retry denemelerinin, repeat çalıştırmalarının veya tarayıcı projelerinin sonuçları eksikleri kapatamaz. Beklenen hata olarak işaretlenmiş test, başarılı akışı doğrulamaz. Sonradan oluşan fixture teardown veya afterEach hatası da sonucu geçersiz kılar.

Boş check callback'i başarısızdır. Assertion'ın gerçek iş kuralını doğru anlatması test yazarının sorumluluğudur. FlowProof bütün önemli davranışları kendiliğinden keşfetmez ve uygulamanın genel doğruluğunu garanti etmez.

## Sentetik demoyu bu çalışma kopyasında çalıştırın

```sh
npm ci
npx --no-install playwright install chromium firefox webkit
npm run build
npm run demo
npm run demo:broken
```

`npm run demo`, Playwright demo testlerini çalıştırır; yerel web sunucusunu açıp kapatır. Uygulamayı açık bırakmaz.

`npm run demo:broken`, kaydedilmiş gibi görünen verinin yenilemeden sonra kaybolduğu kusuru bilerek çalıştırır. İçteki Playwright testinin başarısız olması beklenir. Dıştaki demo betiği ancak beklenen kalıcılık hatasını ve başarısız kanıt kapısını doğrularsa sıfır çıkış kodu verir. Bu sıfır kod, kusurlu uygulamanın testi geçtiği anlamına gelmez.

Demo, sentetik kayıtları tarayıcı context'ine bağlı sunucu belleğinde tutar. Yenileme testi, sayfa yenilendikten sonra sunucudaki verinin okunabildiğini gösterir. Veritabanı dayanıklılığı veya sunucu yeniden başlatıldıktan sonra kalıcılık iddiası yoktur.

Yalnız örnek uygulamayı ayrı terminalde başlatmak için:

```sh
node examples/crud/server.mjs
```

Varsayılan adres `http://127.0.0.1:4173`. Başka port için `FLOWPROOF_DEMO_PORT` kullanın. Gerçek müşteri verisi girmeyin.

## Paketi temiz bir tüketici projeye kurun

Bu çalışma kopyasında:

```sh
npm run build
npm pack
```

Yeni ve boş bir tüketici projede aşağıdaki arşiv yolunu `npm pack` çıktısındaki gerçek dosya adıyla değiştirin. TypeScript örnekleri ESM kullanır; komutlar package.json içinde `"type": "module"` ayarını oluşturur. Yerel modül import'ları `.js` uzantısı kullanır.

```sh
npm init -y
npm pkg set type=module
npm install --save-dev /absolute/path/to/generated-package.tgz @playwright/test@1.66.1
npx --no-install playwright install chromium
```

Bu işlem yerel paket arşivini sınar. npm registry'den aynı sürümün temiz kurulması ayrıca doğrulanır.

Yayımlanmış sürümü tüketici projenize npm üzerinden kurun:

```sh
npm install --save-dev @tosundebug/flowproof@0.1.0 @playwright/test@1.66.1
```

Scope içermeyen başka paketi bunun yerine kurmayın.

## Akışı tanımlayın

Tüketici proje kökünde `flow-manifest.ts` oluşturun:

```ts
import { validateManifest } from '@tosundebug/flowproof';

export const manifest = validateManifest({
  schemaVersion: 1,
  flows: [
    {
      id: 'record-save',
      page: '/',
      scenarios: [
        {
          id: 'happy',
          requiredSteps: ['open', 'save', 'reload'],
          requiredAssertions: [
            'api-status',
            'api-business',
            'saved',
            'persisted',
          ],
        },
      ],
    },
  ],
});
```

`page`, amaçlanan sayfayı tarif eder; tarayıcıyı kendiliğinden yönlendirmez. Zorunlu adımlar ön koşul, etkileşim ve yenileme işlemlerini ifade edebilir. ID'ler harfle başlamalı; yalnız harf, rakam, alt çizgi ve kısa çizgi içermeli; en fazla 64 karakter olmalıdır. Kişisel veri veya sır kullanmayın.

Uygulanabilir senaryoda en az bir zorunlu assertion gerekir. Uygulanamayan senaryo için boş olmayan `notApplicable` gerekçesi yazılır ve hiçbir zorunluluk tanımlanmaz. Boş veya bütünüyle uygulanamaz manifest reddedilir.

## Playwright bağlantısı

`playwright.config.ts`:

```ts
import { defineConfig } from '@playwright/test';
import { manifest } from './flow-manifest.js';

export default defineConfig({
  testDir: './tests/flows',
  retries: 0,
  reporter: [
    ['list'],
    ['@tosundebug/flowproof/reporter', { manifest }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
  ],
});
```

**FlowProof için ayrı test suite'i kullanın.** Bir akışla eşleşmeyen testler strict reporter kapısını başarısız yapar. Uygulanabilir her manifest senaryosu, yapılandırılmış her Playwright projesinde zorunludur. Yeni tarayıcı projesi eklemek o proje için aynı zorunlulukları ekler.

Sentetik örnek için sunucuyu tüketici proje kökünden ayrı terminalde başlatın:

```sh
node node_modules/@tosundebug/flowproof/examples/crud/server.mjs
```

Ardından tüketici projede `tests/flows/save.spec.ts` oluşturun:

```ts
import { expect } from '@playwright/test';
import { createFlowTest } from '@tosundebug/flowproof/playwright';
import { manifest } from '../../flow-manifest.js';

const test = createFlowTest(manifest);

test('save survives a page reload', async ({ page, flow }) => {
  await flow.run('record-save', 'happy', async (f) => {
    await f.step('open', async () => {
      await page.goto('/');
      await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
      await page.getByLabel('Name', { exact: true }).fill('Sample task');
    });

    const responsePromise = page.waitForResponse((response) =>
      new URL(response.url()).pathname === '/api/records' &&
      response.request().method() === 'POST'
    );

    await f.step('save', async () => {
      await page.getByRole('button', { name: 'Save', exact: true }).click();
    });

    const response = await responsePromise;

    await f.check('api-status', async () => {
      expect(response.status()).toBe(201);
    });

    await f.check('api-business', async () => {
      expect(await response.json()).toMatchObject({
        ok: true,
        name: 'Sample task',
      });
    });

    await f.check('saved', async () => {
      await expect(page.getByRole('status')).toContainText('Saved');
    });

    await f.step('reload', async () => {
      await page.reload();
    });

    await f.check('persisted', async () => {
      await expect(page.getByTestId('saved-name')).toHaveText('Sample task');
    });
  });
});
```

Çalıştırma:

```sh
npx --no-install playwright test
npx --no-install flowproof-contracts check flowproof-report/report.json
```

API yanıtını test açıkça inceler. FlowProof yanıt gövdesini kendiliğinden rapora kaydetmez.

`flow.run`, `f.step` ve `f.check` çağrılarını mutlaka await edin. Yinelenen veya iç içe oturumlar, yinelenen ID'ler, kapanmış oturumu kullanma ve fixture sonunda bitmemiş işler hata üretir. Yalnız Node `assert` kullanılması check kanıtı olarak desteklenmez.

## Rapor ve CI

Varsayılan dosyalar `flowproof-report/report.json` ve `flowproof-report/index.html`. Çıkış klasörünü reporter seçeneği `outputDir` ile değiştirebilirsiniz.

JSON zarfı `schemaVersion`, `manifest`, `run` ve `result` alanlarını içerir. CLI, giriş verisini doğrular; sonucu manifest ve çalıştırma kanıtından yeniden hesaplar. Kaydedilmiş `result.passed` alanına güvenerek karar vermez.

Offline kontrol, raporun güncelliğini, mevcut commit veya çalıştırmaya ait olduğunu ya da kaynağını kanıtlamaz. CI'da aynı güncel job'un ürettiği raporu kontrol edin ve yeni bir çıktı klasörü kullanın; eski başarılı dosya, yapılmamış bir çalıştırmanın yerine geçmemelidir.

| Komut | Amaç |
|---|---|
| `flowproof-contracts validate flows.json` | JSON manifestini doğrular. |
| `flowproof-contracts check flowproof-report/report.json` | Kanıt kapısını yeniden hesaplar. |
| `flowproof-contracts render flowproof-report/report.json flowproof.html` | Yerel HTML raporu üretir. |

CLI JSON dosyası kabul eder. TypeScript manifest modülünü `validate` ile kontrol etmek için önce JSON karşılığı gerekir.

`check` çıkış kodları: `0` doğrulanmış sözleşme, `1` karşılanmamış zorunluluk, `2` bozuk giriş veya işleme hatası. Kurulmuş tüketici projede `npx --no-install flowproof-contracts` kullanmak, yerel binary yoksa başka registry paketine gidilmesini önler.

Flaky retry varsayılan olarak başarısızdır. Reporter'da `failOnFlaky: false` seçilirse son tamamlanmış başarılı deneme değerlendirilebilir; flaky işareti raporda korunur. Farklı retry denemelerinin assertion'ları birleştirilmez.

İlk sürümde sharding ve blob-report merge desteklenmez. `expect.toPass`, `expect.poll` ve benzeri retry konteynerlerinin içindeki geçici başarısız beklentiler başarılı kanıt olarak yorumlanmaz. Ayrıntılar [NOT_SUPPORTED](NOT_SUPPORTED.md) içinde.

GitHub Action, `TosunDebug/flowproof@v0.1.0` referansıyla kullanılabilir. Sabit kod referansı için `79679acc4b95c74ab8a369783736a89f9d0593ce` commit'ini kullanın. Rapor kapısı belgelenen Node 24 hosted CI çalıştırmalarında geçti; ayrıntılar [sürüm notlarında](https://github.com/TosunDebug/flowproof/releases/tag/v0.1.0). Marketplace listelenmesi ayrı bir adımdır ve gerçekleştiği iddia edilmez.

## Veri sınırı

Rapor, açıkça verdiğiniz sözleşme ve sınırlı teknik sonuçları içerir. FlowProof request body, cookie, tüm header'lar, DOM, ekran görüntüsü, video veya trace toplamayı kendiliğinden yapmaz. Ham expectation argümanları ve hata mesajları rapora alınmaz.

Playwright'ın kendi artifact'leri ayrı yapılandırılır ve hassas bilgi içerebilir. Manifestte sentetik değerler kullanın; dosyaları paylaşmadan önce inceleyin.

## Uyumluluk ve yayın kanıtı

Başlangıç entegrasyon hedefi Playwright 1.66.1. Node 22, 24 ve 26 aday runtime hatlarıdır; belgeler hazırlanırken yerelde yalnız Node 24 mevcuttu. Planlanan matris, çalıştırılmış destek matrisi değildir.

İlk sürüm gerçek runtime/tarayıcı kontrollerini, bağımsız incelemeyi, paket arşivinden tüketici kurulumunu, registry kurulumunu ve dış CI sonucunu ayrı kaydetmelidir. Çalıştırılmayanlar NOT_RUN olarak kalır.

## Lisans

MIT. Bağımlılıkların kendi lisans ve atıfları geçerlidir.
