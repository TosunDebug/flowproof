# Changelog / Değişiklik kaydı

## 0.6.0

### English

- Add opt-in `check --json --details` for bounded, structured scenario and obligation statuses computed from validated evidence. Omitted counts make limits explicit. Default JSON output and exit codes remain unchanged.
- Details include contract and project identifiers. They do not contain raw failure messages, and they do not establish source, browser identity, or report freshness.

### Türkçe

- `check --json --details` seçeneği, doğrulanan kanıttan yeniden hesaplanan sınırlı ve yapılandırılmış senaryo ve yükümlülük durumlarını gösterir. Atlanan sayıların alanları sınırı belirtir. Varsayılan JSON ve çıkış kodları değişmez.
- Ayrıntılar sözleşme ve proje kimliklerini içerir. Ham hata mesajlarını içermez, kaynağı, tarayıcı kimliğini veya raporun güncelliğini kanıtlamaz.

## 0.5.1

- The synthetic single-record save checks its fresh ID after reload and verifies exactly one matching record.
- Add fixtures for the same name with a wrong or missing ID and a duplicate match.

### Türkçe

- Sentetik tek kayıt örneği, yeni kimliği yenilemeden sonra ve tam bir eşleşen kayıt bulunduğunu doğrular.
- Aynı isimli yanlış veya eksik kimlik ve yinelenen eşleşme için regresyon senaryoları eklendi.

Version entries describe behavior changes. Actual runtime/browser, package, registry and CI results belong to the linked release evidence; unrun checks remain NOT_RUN. English and Turkish sections describe the same material scope.

Sürüm kayıtları davranış değişikliklerini anlatır. Gerçek runtime/tarayıcı, paket, registry ve CI sonuçları bağlantılı yayın kanıtında tutulur; çalıştırılmayanlar NOT_RUN kalır. English ve Türkçe bölümleri aynı maddi kapsamı anlatır.

## 0.5.0

### English

- Added opt-in `check --json` for CI consumers: a deterministic single JSON object with recomputed evidence counts/issue codes, separate manifest/revision/project expectation statuses and the unchanged 0/1/2 exit semantics.
- Invalid or unreadable input and malformed check options return a fixed `invalid_input` JSON object when JSON mode is requested, with no partial result or raw path/error echo. Valid failed evidence remains distinct from an input error.
- `--explain` composes with JSON as bounded, escaped diagnostic text. Default JSON omits supplied identities and declared names; default human output, report schema, evaluator, Action logging and dependency ranges remain unchanged.
- Added synthetic CLI acceptance cases, actual runner pass/failure controls and installed-package JSON checks. JSON summaries do not prove freshness, origin, browser identity or business-rule correctness.

### Türkçe

- CI tüketicileri için isteğe bağlı `check --json` eklendi: yeniden hesaplanan kanıt sayıları/issue kodları, ayrı manifest/revizyon/proje beklenti durumları ve değişmeyen 0/1/2 çıkış anlamlarıyla deterministik tek JSON nesnesi.
- JSON modu istendiğinde geçersiz veya okunamayan giriş ve bozuk check seçenekleri sabit `invalid_input` JSON nesnesi döndürür; kısmi sonuç veya ham yol/hata yazdırılmaz. Geçerli fakat başarısız kanıt, girdi hatasından ayrı kalır.
- `--explain`, JSON içinde sınırlı ve kaçışlanmış tanı metni olarak kullanılabilir. Varsayılan JSON verilen kimlikleri ve beyan edilen adları içermez; varsayılan insan çıktısı, rapor şeması, değerlendirici, Action log biçimi ve bağımlılık aralıkları korunur.
- Sentetik CLI kabul vakaları, gerçek runner başarı/hata kontrolleri ve kurulu paket JSON kontrolleri eklendi. JSON özetleri güncellik, köken, tarayıcı kimliği veya iş kuralı doğruluğu kanıtlamaz.

## 0.4.0

### English

- Added optional `--expect-projects <projects.json>` to require an independently authored exact Playwright project set. Missing or unexpected projects fail even when a selected subset passes its embedded contract; ordering is ignored and names remain case-sensitive.
- Shared the existing report-project name rules, preserving unnamed default, Unicode and spaced names. Invalid or duplicate lists are input errors. The new expectation combines with manifest/revision expectations and never overrides failed evidence.
- Added the matching composite Action input, an independently authored project list in CI, real selected/full-project regression controls and installed-package checks.
- Preserved schema version 1, default CLI behavior, 0/1/2 meanings, dependency ranges and same-attempt evaluation. Project matching compares declared names; it does not prove browser identity, origin or freshness, or add per-project scenario applicability.

### Türkçe

- Bağımsız yazılmış tam Playwright proje kümesini zorunlu kılan, isteğe bağlı `--expect-projects <projects.json>` eklendi. Seçilmiş bir alt küme kendi gömülü sözleşmesini geçse bile eksik veya fazladan proje başarısız olur; sıralama önemsiz, adlar büyük/küçük harfe duyarlıdır.
- Mevcut rapor-proje adı kuralları ortaklaştırıldı; adsız varsayılan proje, Unicode ve boşluklu adlar korundu. Geçersiz veya yinelenen listeler girdi hatasıdır. Yeni beklenti manifest/revizyon beklentileriyle birleşir ve başarısız kanıtı geçirmez.
- Karşılık gelen composite Action girdisi, CI'da bağımsız yazılmış proje listesi, gerçek seçili/tam proje regresyon kontrolleri ve kurulu paket kontrolleri eklendi.
- Şema sürüm 1, varsayılan CLI davranışı, 0/1/2 anlamları, bağımlılık aralıkları ve aynı denemeye bağlı değerlendirme korundu. Proje eşleştirme beyan edilen adları karşılaştırır; tarayıcı kimliği, köken veya güncellik kanıtlamaz ve proje bazında senaryo uygulanabilirliği eklemez.

## 0.3.0

### English

- Added optional `--expect-manifest` and `--expect-commit` to `check`. The independently supplied canonical contract and exact full 40/64-hex revision must match the validated report; missing or mismatched declared identity fails even when the embedded contract passes.
- Added optional composite Action inputs and independently exported demo manifest checks in CI. CLI, Action-wrapper and packed-consumer controls cover matching, mismatched and invalid expectations.
- Preserved schema version 1, default check output, 0/1/2 semantics, init/render, dependency ranges and same-attempt evaluation. Identity matches are consistency controls, not signatures or origin/freshness verification, and never rescue failed evidence.

### Türkçe

- `check` için isteğe bağlı `--expect-manifest` ve `--expect-commit` eklendi. Bağımsız verilen kanonik sözleşme ve tam 40/64 hex revizyon doğrulanmış raporla eşleşmelidir; gömülü sözleşme geçse bile eksik veya uyuşmayan beyan edilen kimlik başarısız olur.
- İsteğe bağlı composite Action girdileri ve CI'da bağımsız dışa aktarılmış demo manifesti kontrolleri eklendi. CLI, Action wrapper ve paket tüketicisi kontrolleri eşleşen, uyuşmayan ve geçersiz beklentileri kapsar.
- Şema sürüm 1, varsayılan check çıktısı, 0/1/2 anlamları, init/render, bağımlılık aralıkları ve aynı denemeye bağlı değerlendirme korundu. Kimlik eşleşmeleri tutarlılık kontrolüdür; imza veya kaynak/güncellik doğrulaması değildir ve başarısız kanıtı geçirmez.

## 0.2.0

### English

Added:

- Offline `flowproof-contracts init --demo [new-directory]`, defaulting to `flowproof-demo`. It creates a dedicated synthetic Chromium suite with an independent private ESM package boundary, local server lifecycle and local report paths. It refuses an existing target and leaves parent package/config/source/lock files unchanged. It does not install dependencies or browsers, access a real application or run tests during initialization.
- `flowproof-contracts check <report.json> --explain`: deterministic, bounded descriptions of validated issue codes and unmet obligations, with escaped terminal labels and explicit omitted counts. It recomputes the gate and retains 0/1/2 exit behavior.

Fixed:

- `render` rejects using the input report itself, including aliases, as its output. Rejection exits with 2 and preserves the JSON source. Rendering to a different existing HTML destination remains supported.

Preserved:

- Manifest/evidence schema version 1, same-attempt obligations, conservative final status, default flaky rejection, package identity, peer range and minimum runtime contract.
- The three-file manual ESM example remains available. A generated demo PASS does not verify a consumer's application or database durability.

Validation: see the [0.2.0 release evidence](https://github.com/TosunDebug/flowproof/releases/tag/v0.2.0) for the checks actually executed on this version. Historical 0.1.0 results are not a 0.2.0 PASS claim.

### Türkçe

Eklenenler:

- Varsayılan hedefi `flowproof-demo` olan, çevrimdışı `flowproof-contracts init --demo [new-directory]`. Bağımsız private ESM paket sınırı, yerel sunucu yaşam döngüsü ve yerel rapor yollarıyla ayrı bir sentetik Chromium suite'i oluşturur. Mevcut hedefi reddeder; ana projenin paket/config/kaynak/lock dosyalarını değiştirmez. Init sırasında bağımlılık veya tarayıcı kurmaz, gerçek uygulamaya erişmez ve test çalıştırmaz.
- `flowproof-contracts check <report.json> --explain`: doğrulanmış issue kodları ve karşılanmamış zorunluluklar için deterministik, sınırlı açıklamalar; kaçışlanmış terminal etiketleri ve açık gösterilmeyen öğe sayıları. Kanıt kapısını yeniden hesaplar, 0/1/2 çıkış davranışını korur.

Düzeltilenler:

- `render`, giriş raporunun kendisinin veya alias'larının çıkış olarak kullanılmasını reddeder. Ret sonucu 2 ile çıkar ve JSON kaynağını korur. Farklı bir mevcut HTML hedefine yeniden render desteklenmeye devam eder.

Korunanlar:

- Manifest/kanıt şeması sürüm 1, aynı denemede tamamlanan zorunluluklar, temkinli nihai durum, varsayılan flaky reddi, paket kimliği, peer aralığı ve minimum runtime sözleşmesi.
- Üç dosyalı elle kurulum ESM örneği kullanılabilir. Oluşturulan demonun PASS sonucu, tüketicinin uygulamasını veya veritabanı dayanıklılığını doğrulamaz.

Doğrulama: bu sürümde gerçekten çalıştırılmış kontroller [0.2.0 yayın kanıtında](https://github.com/TosunDebug/flowproof/releases/tag/v0.2.0) yer alır. Tarihsel 0.1.0 sonuçları, 0.2.0 için PASS iddiası değildir.

## 0.1.0 — 2026-12-23

### English

Initial scope: versioned flow/scenario/step/assertion manifests; Playwright fixtures using real expectations; same-attempt evaluation across tests, retries, repeats, workers and projects; minimal JSON and escaped HTML; validate/check/render CLI; synthetic CRUD and negative controls; local-report composite Action; MIT and contribution/security documentation.

Boundaries: no sharding/blob merge; flaky results and unmapped dedicated-suite tests fail by default; transient failed expectations inside retry containers do not become verified evidence; business semantics and manifest completeness remain the author's responsibility.

Recorded evidence: 43 unit and 30 real-runner integration tests across four hosted jobs. Ubuntu/Windows Node 24 jobs also ran 21 demo tests across three browsers, four intended negative controls plus one repaired control, the packed consumer and the Action gate. Node 22/26 browser/package steps were NOT_RUN. A separate Windows Node v24.19.0/Chromium registry consumer verified 32 installed package files, the README example and CLI check/render. Source/tag/tarball history remains unchanged. See the [0.1.0 release](https://github.com/TosunDebug/flowproof/releases/tag/v0.1.0) for exact versions and evidence.

### Türkçe

İlk kapsam: sürümlü flow/scenario/step/assertion manifestleri; gerçek beklenti kullanan Playwright fixture'ları; test, retry, repeat, worker ve projeler arasında aynı denemeye bağlı değerlendirme; sınırlı JSON ve kaçışlanmış HTML; validate/check/render CLI; sentetik CRUD ve olumsuz kontroller; yerel rapor kullanan composite Action; MIT ve katkı/güvenlik belgeleri.

Sınırlar: sharding/blob merge yoktur; flaky sonuçlar ve ayrı suite'teki eşleşmemiş testler varsayılan olarak başarısızdır; retry konteynerlerindeki geçici başarısız beklentiler doğrulanmış kanıta dönüşmez; iş kuralının anlamı ve manifestin eksiksizliği yazarın sorumluluğundadır.

Kaydedilmiş kanıt: dört hosted job'da 43 unit ve 30 gerçek runner entegrasyon testi. Ubuntu/Windows Node 24 job'ları ayrıca üç tarayıcıda 21 demo testini, dört amaçlı olumsuz kontrol ve bir düzeltilmiş kontrolü, paket arşivinden tüketici kurulumunu ve Action kapısını çalıştırdı. Node 22/26 tarayıcı/paket adımları NOT_RUN kaldı. Ayrı Windows Node v24.19.0/Chromium registry tüketicisi 32 kurulu paket dosyasını, README örneğini ve CLI check/render akışını doğruladı. Kaynak/tag/tarball tarihçesi değiştirilmedi. Kesin sürümler ve kanıtlar için [0.1.0 yayınına](https://github.com/TosunDebug/flowproof/releases/tag/v0.1.0) bakın.
