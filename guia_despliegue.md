# Guía de Despliegue en Vercel 🚀

Desplegar tu menú en Vercel es muy sencillo y gratuito. Sigue estos pasos:

### 1. Preparación
- Asegúrate de tener tu código en un repositorio de **GitHub**, GitLab o Bitbucket.
- Ya te incluí el archivo `vercel.json` que configuré para que tus enlaces se vean limpios (puedes usar `/admin` en lugar de `admin.html`).

### 2. Importar en Vercel
1. Ve a [vercel.com](https://vercel.com) e inicia sesión con tu cuenta de GitHub.
2. Haz clic en **"Add New"** > **"Project"**.
3. Selecciona tu repositorio de la lista.
4. En **"Build and Output Settings"**, no necesitas cambiar nada (Vercel detectará que es HTML puro).
5. Haz clic en **"Deploy"**.

### 3. ¡Listo!
- Vercel te dará una URL (ej. `tu-menu.vercel.app`).
- Cada vez que hagas un cambio (un "push") a tu GitHub, Vercel actualizará tu sitio automáticamente en unos segundos.

---

### Notas de Firebase
- Como ya configuramos Firebase, no necesitas hacer nada adicional en Vercel para que la base de datos funcione. ¡Ya está todo vinculado!
