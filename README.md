# Cohort Explorer

Una página web para mirar los casos que salen del pipeline de biomarcadores BioRAG.

Elegís un biomarcador y un nivel (bajo, normal o alto), y te dice cuántos pacientes
tienen ese resultado. También podés filtrar por proyecto y ver el reporte de un paciente.

Los datos están en `src/datos/` y son archivos JSON. No hace falta internet ni una API.

## Cómo correrlo

```bash
npm install
npm run dev
```

Después abrir http://localhost:5173

## Archivos

```
index.html          la página
src/main.jsx        arranca React
src/App.jsx         toda la aplicación
src/estilos.css     los estilos
src/datos/          los JSON con los casos y los biomarcadores
```

## TODO

- Combinar varios criterios con AND / OR
- Guardar cohortes y compararlas
- Traer datos del GDC
- Estadísticas (mediana, cuantiles, conteos de ICD-10)
- Tests
