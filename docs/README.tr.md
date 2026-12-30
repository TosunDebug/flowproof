# FlowProof by TosunDebug — Türkçe kullanım rehberi

Sentetik tek kayıt demosu, kaydetmenin döndürdüğü yeni kimliği yenileme sonrasında okunan kimlik ve adla karşılaştırır ve tam bir eşleşen kayıt olduğunu doğrular. Bellekte tutulan bu örnek, veritabanı dayanıklılığını veya sunucunun yeniden başlamasından sonraki durumu kanıtlamaz.

**[Hızlı başlangıç](#hızlı-başlangıç-yalıtılmış-sentetik-demo)** · [npm paketi](https://www.npmjs.com/package/@tosundebug/flowproof) · [English](../README.md)

[![CI](https://github.com/TosunDebug/flowproof/actions/workflows/ci.yml/badge.svg)](https://github.com/TosunDebug/flowproof/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](../LICENSE) [![npm](https://img.shields.io/npm/v/%40tosundebug%2Fflowproof)](https://www.npmjs.com/package/@tosundebug/flowproof)

**“Başarıyla kaydedildi” mesajının arkasındaki veri kaybını test aşamasında yakalayın.**

Müşteri kaydettiği verinin daha sonra kaybolduğunu fark ettiğinde uygulamaya duyduğu güveni kaybeder. FlowProof, ekiplerin bir Playwright kullanıcı akışı için tanımladıkları kontrolleri zorunlu kılarak, örneğin sayfa yenilendikten sonra kaydedilen değerin hâlâ bulunduğunu doğrulayarak bu hatayı yayın öncesinde yakalamalarına yardımcı olur. Zorunlu kontrol eksikse veya başarısızsa akış doğrulanmış sayılamaz.

Kayıt başarılı göründüğü halde sayfa yenilenince veri kaybolmuşsa koşuyu başarısız sayın. [Bu depodan çalıştırın](#sentetik-demoyu-bu-çalışma-kopyasında-çalıştırın) (çıktı kısaltıldı):

```text
# Demo uygulaması başarı mesajı gösterir ama kaydı kaybeder. Bu deponun bir klonunda:
$ npm run demo:broken
  ...
    Error: expect(locator).toHaveText(expected) failed
    Locator:  getByTestId('saved-name')
    Expected: "Sample task"
    Received: "(none)"
  ...
FlowProof: 0/1 declared scenario(s) verified; gate failed.
  ...
Expected failure confirmed: success toast did not hide lost persistence. This verification wrapper exits 0.
```

Playwright kullanıcı akışları için sözleşme kanıtı.

FlowProof, testte tanımladığınız bir işlemin bütün zorunlu adım ve doğrulamalarının aynı Playwright test denemesinde tamamlandığını denetler. Örneğin kaydetme işleminde API durum kodunu, API'nin iş sonucunu, arayüz geri bildirimini ve sayfa yenilendikten sonra verinin hâlâ bulunduğunu ayrı ayrı zorunlu kılabilirsiniz.

[English README](../README.md) · [Desteklenmeyen davranışlar](NOT_SUPPORTED.md) · [Katkı](../CONTRIBUTING.md) · [Güvenlik](../SECURITY.md) · [Değişiklik kaydı](../CHANGELOG.md)

## Başarılı sonuç neyi kanıtlar?

Doğru davranışın tanımını siz verirsiniz. FlowProof, adlandırılmış check içinde gerçek Playwright beklentilerinin çalışmasını ister ve oluşan kanıtı manifestteki zorunluluklarla karşılaştırır.

Doğrulanmış sonuç için aynı tamamlanmış ve gerçekten başarılı test denemesinde bütün gerekli adımlar ile assertion'lar bulunmalıdır. Başka testlerin, önceki retry denemelerinin, repeat çalıştırmalarının veya tarayıcı projelerinin sonuçları eksikleri kapatamaz. Beklenen hata olarak işaretlenmiş test, başarılı akışı doğrulamaz. Sonradan oluşan fixture teardown veya afterEach hatası da sonucu geçersiz kılar.

Boş check callback'i başarısızdır. Assertion'ın gerçek iş kuralını doğru anlatması test yazarının sorumluluğudur. FlowProof bütün önemli davranışları kendiliğinden keşfetmez ve uygulamanın genel doğruluğunu garanti etmez.

## Hızlı başlangıç: yalıtılmış sentetik demo

0.6.0 sürümünü npm üzerinden bir tüketici projeye (mevcut bir dizin) kurun; `npm init -y` mevcut `package.json` alanlarını korur.

```sh
cd your-project
npm init -y
npm install --save-dev @tosundebug/flowproof@0.6.0 @playwright/test@1.66.1
```

Ardından aynı tüketici dizininde:

```sh
npm exec --no -- flowproof-contracts init --demo
npm exec --no -- playwright install chromium
npm --prefix flowproof-demo test
```

Test komutu başarılı olduktan sonra aynı raporu tüketici kökünden yeniden inceleyebilirsiniz. CI içinde test komutunun sonucunu koruyun ve aynı koşunun raporunu okuyun:

```sh
npm exec --no -- flowproof-contracts check flowproof-demo/flowproof-report/report.json --explain
```

`init --demo [new-directory]` varsayılan olarak `flowproof-demo` oluşturur. Hedef henüz bulunmamalı, üst dizini ise mevcut olmalıdır. Mevcut dosya, boş dizin veya link reddedilir; force/overwrite seçeneği yoktur. Ayrı demolar için başka bir yeni dizin seçin.

Oluşturulan dizinin kendi private ESM paket sınırı, manifesti, ayrı `playwright.flowproof.config.ts` yapılandırması, `save.flow.ts` testi, sunucu giriş dosyası, README'si ve ignore kuralları vardır. Ana projenin paket ayarları, Playwright yapılandırması, kaynak dosyaları veya lockfile'ı değişmez. CommonJS veya type alanı olmayan bir ana proje bu ESM demoyu barındırabilir; bu, kütüphaneye CommonJS `require` API'si eklemez.

Init yalnız dosya yazar. Bağımlılık kurmaz, tarayıcı indirmez, hedef uygulamaya erişmez ve test çalıştırmaz. Başarı mesajı testin PASS olduğu anlamına gelmez. Yukarıdaki tarayıcı kurulum komutu, gerektiğinde ayrıca sizin çalıştırdığınız bir adımdır.

Ayrı Chromium suite'i, paket içindeki loopback sunucusunu Playwright üzerinden başlatıp durdurur. Varsayılan port 4173'tür; `FLOWPROOF_DEMO_PORT` ile 1024–65535 aralığında başka port seçilebilir. Dolu portta başka bir sunucu kullanılmaz; çalışma başarısız olur. `npm --prefix flowproof-demo test` komutunu tüketici kökünden çalıştırın. Oluşturulan betik yalnız kendi ayrı yapılandırmasını kullanır ve raporu ancak Playwright başarılı olursa kontrol eder; sıradan uygulama testleri dahil edilmez.

Rapor `flowproof-demo/flowproof-report/report.json`, HTML ise `flowproof-demo/flowproof-report/index.html` yolundadır. Playwright çıktıları `flowproof-demo/test-results` altında kalır. Demo aynı denemede API durumunu, iş sonucunu, arayüz geri bildirimini ve yenilemeden sonraki değeri kontrol eder. Sentetik sunucu belleği kullanır; demo PASS sonucu sizin uygulamanızı veya veritabanı dayanıklılığını doğrulamaz.

Kendi sözleşmelerinizi yazarken ayrı suite sınırını koruyun ve aşağıdaki elle kurulum API'sini kullanın. Oluşturulan demo bir örnektir; uygulamanızın kurallarını otomatik keşfetmez.

### Bunun yerine arşivi kaynaktan üretin

Git ile 0.6.0 arşivini etiketinden üretip bir tüketici projeye (klonun yanındaki mevcut bir dizin) kurun.

```sh
git clone --depth 1 --branch v0.6.0 https://github.com/TosunDebug/flowproof.git
cd flowproof
npm ci --ignore-scripts
npm pack
cd ../your-project
npm init -y
npm install --save-dev ../flowproof/tosundebug-flowproof-0.6.0.tgz @playwright/test@1.66.1
```

## Sentetik demoyu bu çalışma kopyasında çalıştırın

```sh
git clone --depth 1 --branch v0.6.0 https://github.com/TosunDebug/flowproof.git
cd flowproof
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

Bunun yerine [npm registry](https://www.npmjs.com/package/@tosundebug/flowproof?activeTab=versions) üzerinden kurmak için `npm install --save-dev @tosundebug/flowproof@0.6.0 @playwright/test@1.66.1` komutunu kullanın.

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

Offline kontrol, raporun güncelliğini, gerçekten mevcut commit veya çalıştırmaya ait olduğunu ya da kaynağını kanıtlamaz. İsteğe bağlı kimlik kontrolleri yalnız beyan edilen değerleri karşılaştırır. CI'da aynı güncel job'un ürettiği raporu kontrol edin ve yeni bir çıktı klasörü kullanın; eski başarılı dosya, yapılmamış bir çalıştırmanın yerine geçmemelidir.

| Komut | Amaç |
|---|---|
| `flowproof-contracts validate flows.json` | JSON manifestini doğrular. |
| `flowproof-contracts check flowproof-report/report.json` | Kanıt kapısını yeniden hesaplar. |
| `flowproof-contracts check flowproof-report/report.json --explain` | Doğrulanmış sorunları ve karşılanmamış zorunlulukları terminalde açıklar. |
| `flowproof-contracts check flowproof-report/report.json --json` | Çıkış kodlarını koruyarak yeniden hesaplanan kapı özetini makinece okunabilir biçimde verir. |
| `flowproof-contracts render flowproof-report/report.json flowproof.html` | Yerel HTML raporu üretir. |

CLI JSON dosyası kabul eder. TypeScript manifest modülünü `validate` ile kontrol etmek için önce JSON karşılığı gerekir.

`check` çıkış kodları: `0` doğrulanmış kanıt ve istenen tüm beklentiler, `1` karşılanmamış zorunluluk veya verilen beklenti, `2` bozuk giriş veya işleme hatası. Kurulmuş tüketici projede `npx --no-install flowproof-contracts` kullanmak, yerel binary yoksa başka registry paketine gidilmesini önler.

`--explain` seçeneğini rapor dosya adından sonra yazın. Çıkış kodları değişmez; yeniden hesaplanan sonuçtan sabit issue-code açıklamalarını, senaryo/proje kimliklerini, eksik veya başarısız zorunlulukları ve ilgili eşleşmemiş test referanslarını gösterir. Ayrıntılı çıktı sınırlıdır ve gösterilmeyen öğe sayısını açıkça bildirir. Etiketlerdeki terminal kontrol karakterleri kaçışlanır; ham hata mesajları, test başlıkları ve istek verisi eklenmez. Açıklama raporun güncelliğini kanıtlamaz ve yetersiz bir oracle'ı doğru hale getirmez.

### CI için makinece okunabilir kontrol

`--json --details` (0.6.0+), yeniden hesaplanan senaryo ve yükümlülük durumlarını yapılandırılmış biçimde sunar. En fazla 25 senaryo ve senaryo başına 20 assertion ile 20 adım gösterilir. Atlanan sayı alanları kesilmeyi belirtir. Sözleşme ve proje kimlikleri yalnız bu seçenek istendiğinde dahil edilir. Hassas adlar kullanmayın ve paylaşmadan önce çıktıyı inceleyin. Ham hata mesajı eklenmez. Raporda tam kanıt bulunur, kontrol sonucu yeniden hesaplar. Bu çıktılar kaynak veya güncellik kanıtı değildir.

```sh
npx --no-install flowproof-contracts check flowproof-report/report.json --json --details
```

Bir script terminal metnini ayrıştırmadan yeniden hesaplanan kapı sonucunu kullanacaksa `--json` (0.5.0+) seçeneğini verin:

```sh
npx --no-install flowproof-contracts check flowproof-report/report.json --json
```

Komut stdout'a bir JSON nesnesi ve ardından yeni satır yazar. `0`, `1` ve `2` çıkış kodları korunur; JSON ayrıştırmak, süreç çıkış kodunu kontrol etmenin yerine geçmez. Varsayılan çıktı insan tarafından okunan metindir. Bu JSON bir kontrol özetidir; tekrar `check` girdisi yapılabilecek rapor zarfı değildir.

Kimlik beklentisi istenmeyen, tek doğrulanmış senaryolu çıktı şu biçimdedir:

```json
{
  "schemaVersion": 1,
  "kind": "flowproof-check",
  "status": "passed",
  "exitCode": 0,
  "evidence": {
    "passed": true,
    "summary": {
      "total": 1, "defined": 1, "executed": 1, "verified": 1,
      "failed": 0, "notRun": 0, "notApplicable": 0, "unspecified": 0
    },
    "issues": []
  },
  "expectations": {
    "manifest": "not_requested",
    "commit": "not_requested",
    "projects": "not_requested"
  },
  "explanation": null,
  "error": null,
  "limitations": {
    "freshnessVerified": false,
    "originVerified": false,
    "browserIdentityVerified": false
  }
}
```

| Alan | Anlamı |
|---|---|
| `status` / `exitCode` | `passed` / `0`, `failed` / `1` veya `invalid_input` / `2`. |
| `evidence` | Yeniden hesaplanan `passed`, senaryo sayıları ve sabit issue kodları. Ayrı istenen bir beklenti başarısızken kanıtın kendisi başarılı olabilir. |
| `expectations` | `manifest`, `commit` ve `projects` değerleri `not_requested`, `matched` veya `mismatch` olur; `commit` ayrıca `missing` olabilir. İstenen bütün beklentiler geçmelidir. |
| `explanation` | Varsayılan `null`. `--explain` ile mevcut sınırlı açıklama tek JSON metni olarak eklenir; bu insan için tanı metnidir, yapılandırılmış API değildir. |
| `error` | Başarısız kapı dahil, geçerli kanıtta `null`. Geçersiz girişte sabit `invalid_input` kodu ve genel mesaj bulunur. |

`--json`, beklenti seçenekleri ve `--explain` ile rapor yolundan sonra istenen sırada birleştirilebilir. `check` çağrısında `--json` bulunduğunda bozuk seçenekler, geçersiz beklenti dosyaları, okunamayan raporlar ve geçersiz kanıt tek bir girdi-hatası JSON nesnesi üretir. Bu durumda `evidence`, `expectations` ve `explanation` alanları `null` olur; kısmi başarılı sonuç yazılmaz. Olağan doğrulama yolları JSON modunda stderr'e ek insan metni veya tanı yazmaz.

Varsayılan JSON manifest içeriğini, rapor/beklenti yollarını, revizyon değerlerini, proje adlarını, ham hata mesajlarını ve test başlıklarını içermez. İsteğe bağlı `--explain`, terminal açıklamasıyla aynı kaçışlanmış beyan edilen kimlikleri içerir; kimlikler yine hassas veriden arındırılmalıdır. Aynı doğrulanmış giriş ve seçenekler için sonuç deterministiktir, zaman damgası içermez. Çevrimdışı kontrol güncelliği, kökeni, gerçek tarayıcı kimliğini veya uygulama doğruluğunu kanıtlamaz.

CLI, `--json` için çıktı dosyası oluşturmaz. CI stdout'u kaydediyorsa giriş raporundan ayrı tutun ve komutun çıkış kodunu koruyun. Composite Action mevcut insan tarafından okunan log biçimini sürdürür; bu seçenek CLI'a aittir.

### Beklenen sözleşmeyi, revizyonu ve projeleri kontrol edin

Bağımsız yazılmış güncel JSON manifestini `--expect-manifest current-flows.json` ile verin. FlowProof iki manifesti doğrular ve kanonik özetlerini karşılaştırır. Alan ve zorunluluk sıralamasındaki farklar uyuşmazlık oluşturmaz; sözleşme değişiklikleri oluşturur. Yalnız eski gömülü sözleşmesini geçen rapor bu kapıda başarısız olur.

`--expect-commit` ile tam 40 veya 64 hex karakterli revizyonu verin (büyük/küçük harf duyarsız). Reporter mevcut olduğunda desteklenen `GITHUB_SHA` değerini kaydeder. Eksik, kısaltılmış veya farklı kaydedilmiş revizyon kapıyı başarısız kılar.

Amaçlanan Playwright proje kümesini zorunlu kılmak için bağımsız yazılmış JSON dizisini `--expect-projects projects.json` ile verin. Chromium, Firefox ve WebKit amaçlanmış olsa bile yalnız Chromium çalıştırılan başarılı bir koşu kendi sözleşmesini geçebilir. Eksik veya fazladan proje beklentiyi başarısız kılar; sıralama önemsizdir ancak adlar büyük/küçük harfe duyarlıdır, boşlukları kırpılmaz ve normalize edilmez.

Yukarıdaki tek projeli suite için `projects.json` dosyasını şöyle yazın:

```json
["chromium"]
```

Deponun üç tarayıcılı demosu için `["chromium", "firefox", "webkit"]` kullanın. Adlar rapordaki projelerle aynı kurallara uyar: en fazla 128 UTF-16 kod biriminden oluşan, ASCII kontrol karakteri içermeyen metinler. Boşluklar ve Unicode desteklenir. `[""]` adsız varsayılan projeyi temsil eder; boş dizi veya yinelenen adlar geçersizdir. Beklenen proje listesini veya manifesti kontrol edilen rapordan üretmeyin.

Aşağıdaki örnek tam revizyonu CI job'unuzdaki beklenen revizyonla değiştirin:

```sh
npx --no-install flowproof-contracts check flowproof-report/report.json --expect-manifest current-flows.json --expect-commit 0123456789abcdef0123456789abcdef01234567 --expect-projects projects.json --explain
```

Üç seçenek bağımsızdır, rapor yolundan sonra istenen sırada verilebilir ve `--explain` ile birleştirilebilir. Her seçenek yalnız bir kez kullanılabilir. Verilen her beklenti ve yeniden hesaplanan kanıt geçmelidir. Geçerli uyuşmazlık veya eksik kaydedilmiş revizyon 1; geçersiz beklenen manifest/proje listesi, tam revizyon veya seçenek biçimi 2 ile çıkar. Yalnız eşleşme durumları yazdırılır; verilen kimlikler, proje adları ve manifest içeriği yazdırılmaz. Beklenti içermeyen çağrılar önceki davranışını korur.

Bu kontroller beyan edilen değerleri karşılaştırır; kökeni doğrulamaz, güncelliği kanıtlamaz ve bir proje adının belirli bir tarayıcı/runtime'ı temsil ettiğini doğrulamaz. Aynı revizyon, sözleşme ve proje kümesine ait eski rapor yine eşleşebilir. Aynı güncel job'dan taze çıktı kullanın. Uygulanabilir her senaryo, raporda kayıtlı her projede zorunlu kalır; bu seçenek proje bazında senaryo uygulanabilirliği eklemez.

`render`, çıkışın giriş raporuyla aynı dosya veya onun bir alias'ı olmasını reddeder: `2` ile çıkar ve JSON kaynağını korur. Farklı bir mevcut HTML dosyasına yeniden render yapılması desteklenmeye devam eder.

Flaky retry varsayılan olarak başarısızdır. Reporter'da `failOnFlaky: false` seçilirse son tamamlanmış başarılı deneme değerlendirilebilir; flaky işareti raporda korunur. Farklı retry denemelerinin assertion'ları birleştirilmez.

Sharding ve blob-report merge desteklenmez. `expect.toPass`, `expect.poll` ve benzeri retry konteynerlerinin içindeki geçici başarısız beklentiler başarılı kanıt olarak yorumlanmaz. Ayrıntılar [NOT_SUPPORTED](NOT_SUPPORTED.md) içinde.

0.4.0 GitHub Action, 0.3.0'daki `expected-manifest` ve `expected-commit` girdilerinin yanına isteğe bağlı `expected-projects` (workspace'e göre JSON dizi yolu) girdisini ekler. Varsayılan olarak hepsi boştur; önceki davranış korunur. Beklenen dosyaları rapordan bağımsız yazın. Sürüm kullanılabilir olduğunda doğrulanmış kaynak commit'ini sabitleyin veya `TosunDebug/flowproof@v0.6.0` kullanın. Marketplace listelenmesi ayrı bir adımdır ve gerçekleştiği iddia edilmez.

```yaml
- uses: TosunDebug/flowproof@v0.6.0
  with:
    report: flowproof-report/report.json
    expected-manifest: current-flows.json
    expected-projects: projects.json
    expected-commit: ${{ github.sha }}
```

## Veri sınırı

Rapor, açıkça verdiğiniz sözleşme ve sınırlı teknik sonuçları içerir. FlowProof request body, cookie, tüm header'lar, DOM, ekran görüntüsü, video veya trace toplamayı kendiliğinden yapmaz. Ham expectation argümanları ve hata mesajları rapora alınmaz.

Playwright'ın kendi artifact'leri ayrı yapılandırılır ve hassas bilgi içerebilir. Manifestte sentetik değerler kullanın; dosyaları paylaşmadan önce inceleyin.

## Uyumluluk ve yayın kanıtı

**Sürüm rehberi: 0.6.0.** Bu talimatlar `@tosundebug/flowproof@0.6.0` içindir. İsteğe bağlı `check --json` çıktısı 0.5.0 gerektirir. İsteğe bağlı `--expect-projects` kontrolü 0.4.0 gerektirir. `--expect-manifest` ve `--expect-commit` kontrolleri 0.3.0 gerektirir. `init --demo` ve `check --explain` komutları 0.2.0'da eklendi; yayımlanmış 0.1.0 sürümü elle kurulan API'yi ve önceki validate/check/render komutlarını sağlar. Kullanılabilir sürümler için [npm sürüm listesini](https://www.npmjs.com/package/@tosundebug/flowproof?activeTab=versions), gerçekten çalıştırılmış kontroller için [sürüme ait yayın notlarını](https://github.com/TosunDebug/flowproof/releases) inceleyin. Scope içermeyen `flowproof` paketi başka bir projedir.

Entegrasyon hedefi Playwright 1.66.1 olarak kalır. Paketin engine aralığı Node `>=22.14.0 <27`; kaydedilmiş sürüm matrisi Node 22/24/26 hatlarını kullanır. Engine aralığı, aradaki her Node sürümünün test edildiğini kanıtlamaz.

Tarihsel [v0.1.0 yayın kanıtı](https://github.com/TosunDebug/flowproof/releases/tag/v0.1.0), Ubuntu Node 22.24.0, 24.24.0 ve 26.15.0 ile Windows Node 24.24.0 üzerinde 43 unit ve 30 gerçek runner testini kaydeder. Tarayıcı ve paket arşivinden tüketici kontrolleri iki Node 24 ortamında çalıştı; Node 22/26'da bu adımlar NOT_RUN kaldı. Ayrı registry tüketici kontrolü Windows Node v24.19.0 ve Chromium ile yapıldı.

Tarihsel v0.2.0 dahil, gerçekten çalıştırılmış kontroller, ortam, bağımsız inceleme, paket/registry kurulumu ve dış CI sonucu için [sürüme özgü yayın kanıtını](https://github.com/TosunDebug/flowproof/releases) kullanın. Önceki sürümün başarılı kontrolleri sonraki sürümün doğrulaması değildir. Çalıştırılmayanlar NOT_RUN olarak kalır.

## Ücretli tamamlayıcı

[FlowProof Delta](https://tools.webboss.com.tr/tr/tools/flowproof-delta) bu projeden ayrı, ücretli bir üründür. Playwright JSON raporunu ve test dosyalarını okur. Doğrulamasız adımı, eksik await’i, sabit beklemeyi ve sürümde kaybolan denetimi bulur. Satış henüz açılmadı. Bu depo ücretsiz ve MIT lisanslı kalır.

## Lisans

MIT. Bağımlılıkların kendi lisans ve atıfları geçerlidir.
