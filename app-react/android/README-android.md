# App Android (Capacitor)

## Gerar e rodar
```
cd app-react
npm run cap:sync        # build nativo + copia para android/
npx cap open android    # abre no Android Studio; Run para instalar no celular
```
Os ícones/splash vêm de `python scripts/gen-brand.py` (com `--natal` em dezembro).

## Chave do APK de teste (secret do CI)
A chave de debug não fica no repositório. Sem o secret, o build usa a chave de debug padrão
do Android e avisa; no CI ela muda a cada execução, então é preciso desinstalar o APK
anterior antes de instalar o novo.

Para ter uma chave fixa (uma vez só; guarde o arquivo fora do repositório):
```
keytool -genkeypair -storetype pkcs12 -keystore eafit-debug.p12 -alias eafitdebug \
  -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=EAFIT Debug"
base64 -w0 eafit-debug.p12 > eafit-debug.b64
```
No GitHub: Settings > Secrets and variables > Actions > New repository secret
- `ANDROID_DEBUG_KEYSTORE_BASE64`: o conteúdo de `eafit-debug.b64`
- `ANDROID_DEBUG_PASSWORD`: a senha escolhida no keytool

O alias tem que ser `eafitdebug`. No PowerShell, o base64 sai com
`[Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path eafit-debug.p12)))`.
Para usar a mesma chave no PC, defina `EAFIT_DEBUG_STORE_FILE` (caminho completo) e
`EAFIT_DEBUG_PASSWORD`. Quem já tem o APK assinado com a chave antiga precisa desinstalar uma vez.

## Login com Google (obrigatório no Supabase)
Authentication > URL Configuration > Redirect URLs: adicionar
`br.com.eafit.app://auth`
Sem isso o Supabase recusa a volta do Google para o app.

## Links de e-mail abrindo o app (App Links)
O app declara `https://eafit.com.br/app` com `autoVerify`. Para o Android confiar,
publicar em `site-root/.well-known/assetlinks.json` (vai para
https://eafit.com.br/.well-known/assetlinks.json):
```json
[{
  "relation": ["delegate_permission/common.handle_all_urls"],
  "target": {
    "namespace": "android_app",
    "package_name": "br.com.eafit.app",
    "sha256_cert_fingerprints": ["AA:BB:...SHA-256 da chave de assinatura..."]
  }
}]
```
O SHA-256 é o da **"App signing key"** no Play Console (Integridade do app). Para o APK
assinado fora da loja, use só a chave de envio (`keytool -list -v -keystore eafit-upload.p12`).

**Nunca publique o SHA-256 de uma chave de debug no `assetlinks.json`.** Quem tiver a chave
assina um app com o mesmo pacote e passa a receber os links de e-mail (confirmação de cadastro
e nova senha). A antiga chave `eafit-debug.p12` esteve neste repositório público e continua no
histórico do git: considere-a vazada e não a reutilize em lugar nenhum.
Sem o arquivo o link abre no navegador (o PWA), e o login pelo Google continua funcionando.
