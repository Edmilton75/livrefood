# Guia de Instalação e Compilação: App do Motoboy (.APK / PWA)

O aplicativo do entregador (`/loja/:slug/driver`) foi desenvolvido com tecnologias móveis modernas e oferece **duas formas de uso no celular do motoboy**:

---

## 🚀 Método 1: Instalação Instantânea PWA (Recomendado — Sem Computador)

O motoboy não precisa baixar nada da Google Play Store nem passar por processos complexos.

### Como o Motoboy Instala:
1. O motoboy abre o link no navegador **Google Chrome** do celular Android:
   `http://seu-dominio.com/loja/bella-italia/driver`
2. O aplicativo exibe automaticamente o botão: **`[ 📲 Instalar Aplicativo no Celular ]`** (ou o Chrome mostra *"Adicionar à tela inicial"*).
3. Ao tocar em instalar, um ícone de moto é criado na tela inicial do celular.
4. **Recursos Nativos Ativos:**
   * **Tela Cheia (Modo Standalone):** A barra de navegação do navegador some, parecendo um app 100% nativo.
   * **Wake Lock (Tela Sempre Ligada):** O celular não apaga a tela enquanto a moto estiver em movimento no trânsito.
   * **Vibração Tátil:** Vibra o celular quando a cozinha atribui uma nova corrida.
   * **Atalhos de 1 Clique:** Abre direto no **Google Maps** e no **Waze**.

---

## 🤖 Método 2: Gerar o Pacote Nativo Android (.APK) com Capacitor

Se você deseja gerar o arquivo `.apk` físico para enviar pelo WhatsApp ou publicar na Google Play Store:

### Pré-requisitos:
* Node.js instalado.
* Android Studio instalado (com SDK Android).

### Passo a Passo de Compilação:
Abra o terminal na pasta `driver-app`:

```bash
cd C:\Users\Edmilton\.gemini\antigravity\scratch\delivery-saas\driver-app

# 1. Instalar as dependências do Capacitor
npm init -y
npm install @capacitor/core @capacitor/cli @capacitor/android

# 2. Inicializar o projeto Android
npx cap init "Delivery Motoboy" "com.deliverysaas.motoboy" --web-dir .

# 3. Adicionar a plataforma Android
npx cap add android

# 4. Abrir no Android Studio para gerar o APK
npx cap open android
```

### No Android Studio:
1. Clique no menu superior **Build > Build Bundle(s) / APK(s) > Build APK(s)**.
2. O Android Studio gerará o arquivo:
   `android/app/build/outputs/apk/debug/app-debug.apk`.
3. Pronto! Você pode transferir este arquivo `.apk` para qualquer celular Android e instalar diretamente.
