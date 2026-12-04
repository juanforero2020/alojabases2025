
const { Router } = require('express');
const router = Router();
const Catalogo = require('../models/catalogo')
const { eliminarArchivoPublico, URL_UPLOADS } = require('../utils/uploadsConfig')

/**
 * Borra del disco las fotos que este producto ya no usa, siempre que sean archivos
 * nuestros (/uploads/...) y ningún otro producto las tenga referenciadas.
 */
async function limpiarImagenesHuerfanas(rutas, idProducto) {
    const propias = [...new Set((rutas || []).map((r) => String(r || '')))]
        .filter((r) => r.startsWith(URL_UPLOADS + '/'));
    for (const ruta of propias) {
        const enUso = await Catalogo.exists({
            _id: { $ne: idProducto },
            $or: [{ IMAGEN: ruta }, { IMAGEN_PRINCIPAL: ruta }],
        });
        if (!enUso) await eliminarArchivoPublico(ruta);
    }
}

router.post('/newCatalogo', async (req, res) => {
    console.log("entre aqui ")
    const newPCatalogo = new Catalogo({ PRODUCTO:req.body.PRODUCTO,
        NOMBRE_PRODUCTO:req.body.NOMBRE_PRODUCTO, 
        CLASIFICA:req.body.CLASIFICA, 
        REFERENCIA:req.body.REFERENCIA,
        UNIDAD:req.body.UNIDAD,
        DIM: req.body.DIM,
        NOMBRE_COMERCIAL:req.body.NOMBRE_COMERCIAL,
        P_CAJA:req.body.P_CAJA,
        M2:req.body.M2,
        CAL:req.body.CAL,
        CASA:req.body.CASA,
        TIPO:req.body.TIPO,
        ORIGEN:req.body.ORIGEN,
        porcentaje_ganancia:req.body.porcentaje_ganancia,
        APLICACION:req.body.APLICACION,
        VIGENCIA:req.body.VIGENCIA,
        FEC_PRODUCCION:req.body.FEC_PRODUCCION,
        CANT_MINIMA:req.body.CANT_MINIMA,
        ESTADO:req.body.ESTADO,
        IMAGEN:req.body.IMAGEN,
        IMAGEN_PRINCIPAL:req.body.IMAGEN_PRINCIPAL,
        estado2:req.body.estado2,
        notas:req.body.notas,
        precio:req.body.precio});
    await newPCatalogo.save();
    res.json({status: 'Catalogo creado'});
});


router.get('/getCatalogo/:id', async (req, res) => {
    const { id } = req.params;
    const catalogo = await Catalogo.findById(id);
    res.json(catalogo); 
})

router.get('/getCatalogos', async (req, res) => {
    const catalogo = await Catalogo.find();
    res.json(catalogo); 
})

router.get('/getCatalogosActivos', async (req, res) => {
    const catalogo = await Catalogo.find({"ESTADO":"ACTIVO"});
    res.json(catalogo);
})

// Versión ligera: solo PRODUCTO y CANT_MINIMA (para stock mínimo, menos datos = más rápido)
router.get('/getCatalogosActivosLigero', async (req, res) => {
    const catalogo = await Catalogo.find(
        { ESTADO: 'ACTIVO' },
        { PRODUCTO: 1, CANT_MINIMA: 1, _id: 0 }
    ).lean();
    res.json(catalogo);
})

router.put('/updateEstado/:id/:estado', async (req, res,next) => {
    const { id } = req.params;
    const { estado } = req.params;
    await Catalogo.findByIdAndUpdate(id, {$set: {ESTADO:estado}}, {new: true});
    res.json({status: 'Actualización Exitosa'}); 
})

router.put('/update/:id', async (req, res,next) => {
    console.log("entrando")
    const { id } = req.params;
    const newPCatalogo ={ PRODUCTO:req.body.PRODUCTO,
        NOMBRE_PRODUCTO:req.body.NOMBRE_PRODUCTO, 
        CLASIFICA:req.body.CLASIFICA, 
        REFERENCIA:req.body.REFERENCIA,
        UNIDAD:req.body.UNIDAD,
        DIM: req.body.DIM,
        NOMBRE_COMERCIAL:req.body.NOMBRE_COMERCIAL,
        P_CAJA:req.body.P_CAJA,
        M2:req.body.M2,
        CAL:req.body.CAL,
        CASA:req.body.CASA,
        TIPO:req.body.TIPO,
        ORIGEN:req.body.ORIGEN,
        porcentaje_ganancia:req.body.porcentaje_ganancia,
        APLICACION:req.body.APLICACION,
        VIGENCIA:req.body.VIGENCIA,
        FEC_PRODUCCION:req.body.FEC_PRODUCCION,
        CANT_MINIMA:req.body.CANT_MINIMA,
        ESTADO:req.body.ESTADO,
        IMAGEN:req.body.IMAGEN,
        IMAGEN_PRINCIPAL:req.body.IMAGEN_PRINCIPAL,
        estado2:req.body.estado2,
        notas:req.body.notas,
        precio:req.body.precio};
    const anterior = await Catalogo.findById(id).select('IMAGEN IMAGEN_PRINCIPAL').lean();
    await Catalogo.findByIdAndUpdate(id, {$set: newPCatalogo}, {new: true});
    res.json({status: 'Actualización Exitosa'}); 
    if (anterior && Array.isArray(req.body.IMAGEN)) {
        const nuevas = new Set([...(req.body.IMAGEN || []), req.body.IMAGEN_PRINCIPAL].map(String));
        const quitadas = [...(anterior.IMAGEN || []), anterior.IMAGEN_PRINCIPAL].filter((r) => r && !nuevas.has(String(r)));
        limpiarImagenesHuerfanas(quitadas, id).catch((e) => console.error('Limpieza de imágenes:', e.message));
    }
})


router.put('/updateEliminacion/:id/:estado', async (req, res,next) => {
    const { id } = req.params;
    const { estado } = req.params;
    await Catalogo.findByIdAndUpdate(id, {$set: {estado2:estado}}, {new: true});
    res.json({status: 'Actualización Exitosa'}); 
})

router.put('/updateAplicacion/:producto/:aplicacion', async (req, res,next) => {
    const { producto } = req.params;
    const { aplicacion } = req.params;
    console.log("si lo hice"+aplicacion)
    await Catalogo.findOneAndUpdate({"PRODUCTO":producto}, {$set: {APLICACION:aplicacion}}, {new: true});
    res.json({status: 'Actualización Exitosa'}); 
})

router.delete('/delete/:id', async (req, res,next) => {
    const eliminado = await Catalogo.findByIdAndRemove(req.params.id);
    res.json({status: 'Catálogo Eliminado'});
    if (eliminado) {
        limpiarImagenesHuerfanas([...(eliminado.IMAGEN || []), eliminado.IMAGEN_PRINCIPAL], req.params.id)
            .catch((e) => console.error('Limpieza de imágenes:', e.message));
    }
})


module.exports = router;

