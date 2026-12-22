# Eco

App web para practicar idiomas con repetición en voz alta, recuperación activa y habla libre corregida con IA. La primera guía es de alemán, de A2 a B1, para hispanohablantes.

Estado: prototipo.

## La rutina

| Bloque | 30 min | 10 min | Qué se hace |
|---|---|---|---|
| Escuchar y repetir | 10 | 3 | Repetir en voz alta, a velocidad normal, lenta o a la vez que el audio |
| Recuperar de memoria | 10 | 4 | Decir en alemán la frase que se lee en español y comprobarla |
| Hablar libremente | 10 | 3 | Hablar sin guion, recibir correcciones y guardar frases nuevas |

- El cronograma asigna cada día un tema al azar. En cada ronda de 28 días salen todas las unidades sin repetir: primero las de A2 y luego las de B1.
- Los repasos llegan a los 1, 3, 7, 14 y 30 días. Un fallo vuelve a 1 día.
- Un día cuenta para la racha con 8 minutos o más.
- Una vez por semana propone una práctica oral al estilo del examen B1.

## Probarla en local

Necesita Node 20 o posterior. No hay dependencias que instalar.

```
npm start
npm test
```

Abre http://localhost:5173. Solo en local, `?rapido=60` acelera el reloj y `?hoy=2027-01-05` simula otro día.

## Qué funciona en cada sitio

| | Publicada en Claude | En local u otro alojamiento |
|---|---|---|
| Progreso | En la cuenta | En ese navegador |
| Voz y dictado | De Claude | Del navegador, si tiene alemán |
| Corrección con IA | Integrada | Copiando el texto a una IA |

El progreso no se sincroniza entre los dos sitios: se pasa con la copia de seguridad de la sección Progreso.

## Estructura

- `guia.json`: 28 unidades con frases, vocabulario, ideas y la lección equivalente de los libros de referencia (*Menschen A2.2*, *Begegnungen A2* y *Studio 21 B1*), además de tareas B1 y retos. Los `id` no deben cambiar: el progreso depende de ellos.
- `js/logica.js`: repasos, racha y plan del día, sin interfaz.
- `js/plataforma.js`: guardado, voz, dictado e IA.
- `js/app.js`: pantallas y acciones.
- `js/dibujos.js` y `css/estilos.css`: ilustraciones y estilo.
- `tests/`: pruebas de la lógica y de la guía.

Los libros van en `libros/`, que Git ignora. No subas material con derechos de autor.
