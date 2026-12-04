// ==================== CASOS DE COSTOS POR PROCESO ====================
// Cada caso es un modelo completo: departamentos en cadena (Dpto 1 → Dpto 2 → … → Dpto n → almacén).
// Los porcentajes de avance se guardan de 0 a 100.

function procElem(cod, costo, avIF, ciipp = 0, avII = 0) {
    const nombres = { MP: 'Materia prima', MOD: 'Mano de obra directa', CIF: 'Costos indirectos de fabricación' };
    return { cod, nombre: nombres[cod] || cod, costo, avIF, ciipp, avII };
}

function procDpto(id, nombre, d) {
    return Object.assign({
        id, nombre, unidad: 'unidades', enlazar: true,
        uiipp: 0, uprod: 0, uag: 0, utt: 0, utnt: 0, up: 0,
        perdida: 'normal', avPerdida: 100, ciippAnt: 0,
        elementos: [procElem('MP', 0, 100), procElem('MOD', 0, 50), procElem('CIF', 0, 50)]
    }, d);
}

const PROC_CASOS = {
    cocacola: {
        nombre: 'VSS · Línea Coca-Cola 500 ml',
        descripcion: 'Jarabe → mezcla y carbonatación (agrega 300 000 L de agua: unidades agregadas) → embotellado, con merma normal y rotura anormal de botellas.',
        crear: () => ({
            empresa: 'VSS S.A.C.', metodo: 'promedio', moneda: 'S/',
            dptos: [
                procDpto('D1', 'Elaboración de jarabe', {
                    unidad: 'litros', enlazar: false, uiipp: 4000, uprod: 64000, utt: 60000, up: 1200,
                    elementos: [procElem('MP', 156000, 100, 9600, 100), procElem('MOD', 24500, 60, 1100, 50), procElem('CIF', 31200, 60, 1300, 50)]
                }),
                procDpto('D2', 'Mezcla y carbonatación', {
                    unidad: 'litros', uprod: 60000, uag: 300000, utt: 352000, up: 3000,
                    elementos: [procElem('MP', 21600, 100), procElem('MOD', 18900, 40), procElem('CIF', 27300, 40)]
                }),
                procDpto('D3', 'Embotellado y empaque', {
                    unidad: 'litros', uprod: 352000, utt: 340000, utnt: 4000, up: 2500, perdida: 'anormal', avPerdida: 80,
                    elementos: [procElem('MP', 98600, 70), procElem('MOD', 36200, 50), procElem('CIF', 58400, 50)]
                })
            ]
        })
    },

    vss: {
        nombre: 'VSS · Planta de agua San Luis',
        descripcion: '3 departamentos en litros, con inventario inicial, unidades agregadas, unidades terminadas no transferidas y pérdida normal y anormal.',
        crear: () => ({
            empresa: 'VSS S.A.C.', metodo: 'promedio', moneda: 'S/',
            dptos: [
                procDpto('D1', 'Captación y filtración', {
                    unidad: 'litros', enlazar: false, uiipp: 20000, uprod: 500000, utt: 480000, up: 10000,
                    elementos: [procElem('MP', 30000, 100, 1200, 100), procElem('MOD', 18500, 50, 800, 40), procElem('CIF', 22400, 50, 600, 40)]
                }),
                procDpto('D2', 'Ósmosis inversa y ozonización', {
                    unidad: 'litros', uprod: 480000, utt: 420000, up: 36000,
                    elementos: [procElem('MP', 9600, 100), procElem('MOD', 21000, 60), procElem('CIF', 35700, 60)]
                }),
                procDpto('D3', 'Remineralización y almacenamiento', {
                    unidad: 'litros', uprod: 420000, uag: 12000, utt: 410000, utnt: 6000, up: 2000,
                    perdida: 'anormal', avPerdida: 100,
                    elementos: [procElem('MP', 8400, 100), procElem('MOD', 12600, 50), procElem('CIF', 15900, 50)]
                })
            ]
        })
    },

    mina: {
        nombre: 'Minera · Mina y planta (pizarra)',
        descripcion: 'Operaciones mina → Operaciones planta concentradora, en toneladas métricas (TM), con pérdidas normales.',
        crear: () => ({
            empresa: 'Compañía Minera', metodo: 'promedio', moneda: 'S/',
            dptos: [
                procDpto('D1', 'Operaciones mina', {
                    unidad: 'TM', enlazar: false, uprod: 120000, utt: 115000, up: 1000,
                    elementos: [procElem('MP', 1380000, 100), procElem('MOD', 960000, 50), procElem('CIF', 2150000, 50)]
                }),
                procDpto('D2', 'Operaciones planta concentradora', {
                    unidad: 'TM', uprod: 115000, utt: 110000, up: 2000,
                    elementos: [procElem('MP', 690000, 100), procElem('MOD', 520000, 40), procElem('CIF', 1640000, 40)]
                })
            ]
        })
    },

    pizarra: {
        nombre: 'Clase · Ejemplo de la pizarra',
        descripcion: 'UPROD 10 000, UTT 9 500, UP 100, UIFPP 400. MP 99 000, MOD 48 700 (60%), CIF 38 640 (40%) → CU = 19.',
        crear: () => ({
            empresa: 'Caso de clase', metodo: 'promedio', moneda: 'S/',
            dptos: [
                procDpto('D1', 'Dpto 1', {
                    enlazar: false, uprod: 10000, utt: 9500, up: 100,
                    elementos: [procElem('MP', 99000, 100), procElem('MOD', 48700, 60), procElem('CIF', 38640, 40)]
                })
            ]
        })
    },

    king: {
        nombre: 'Excel · King Company (producción normal)',
        descripcion: 'Problema N°06: Dpto A 60 000 unidades iniciadas; Dpto B recibe 46 000.',
        crear: () => ({
            empresa: 'King Company', metodo: 'promedio', moneda: 'S/',
            dptos: [
                procDpto('D1', 'Dpto A', {
                    enlazar: false, uprod: 60000, utt: 46000,
                    elementos: [procElem('MP', 31200, 100), procElem('MOD', 36120, 40), procElem('CIF', 34572, 40)]
                }),
                procDpto('D2', 'Dpto B', {
                    uprod: 46000, utt: 40000,
                    elementos: [procElem('MP', 0, 0), procElem('MOD', 35700, 100 / 3), procElem('CIF', 37920, 100 / 3)]
                })
            ]
        })
    },

    agregadas: {
        nombre: 'Excel · Unidades agregadas',
        descripcion: 'Dpto B recibe 76 000 y agrega 4 000 unidades: el costo del Dpto A se reparte entre 80 000.',
        crear: () => ({
            empresa: 'Caso unidades agregadas', metodo: 'promedio', moneda: 'S/',
            dptos: [
                procDpto('D1', 'Dpto A', {
                    enlazar: false, uprod: 80000, utt: 76000,
                    elementos: [procElem('MP', 200000, 100), procElem('MOD', 289500, 30), procElem('CIF', 96500, 30)]
                }),
                procDpto('D2', 'Dpto B', {
                    uprod: 76000, uag: 4000, utt: 78000,
                    elementos: [procElem('MP', 160000, 100), procElem('MOD', 237600, 60), procElem('CIF', 198000, 60)]
                })
            ]
        })
    },

    perdidas: {
        nombre: 'Excel · Unidades perdidas',
        descripcion: 'Dpto A pierde 2 000; Dpto B agrega 3 000 y pierde 1 000 (pérdida normal).',
        crear: () => ({
            empresa: 'Caso unidades perdidas', metodo: 'promedio', moneda: 'S/',
            dptos: [
                procDpto('D1', 'Dpto A', {
                    enlazar: false, uprod: 30000, utt: 27000, up: 2000,
                    elementos: [procElem('MP', 1012000, 80), procElem('MOD', 828000, 70), procElem('CIF', 274000, 50)]
                }),
                procDpto('D2', 'Dpto B', {
                    uprod: 27000, uag: 3000, utt: 25000, up: 1000,
                    elementos: [procElem('MP', 540000, 100), procElem('MOD', 319200, 70), procElem('CIF', 209600, 70)]
                })
            ]
        })
    },

    protecho: {
        nombre: 'Excel · Protecho (inventario inicial)',
        descripcion: 'Dpto P1 con 3 000 unidades en proceso al inicio (MP 100%, CIF 45%).',
        crear: () => ({
            empresa: 'Protecho', metodo: 'promedio', moneda: 'S/',
            dptos: [
                procDpto('D1', 'Dpto P1', {
                    enlazar: false, uiipp: 3000, uprod: 7500, utt: 6000, utnt: 2000,
                    elementos: [procElem('MP', 360000, 80, 60000, 100), procElem('MOD', 257520, 70, 0, 45), procElem('CIF', 171680, 50, 13500, 45)]
                })
            ]
        })
    }
};
