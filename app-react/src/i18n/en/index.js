// Dicionário pt -> en da interface: a chave é o texto em português exatamente
// como aparece em t('...'). Um arquivo por área; src/lib/i18n.test.js garante
// que todo t('...') do código tenha tradução aqui.
import components from './components';
import libs from './libs';
import pages from './pages';
import dates from './dates';
import extra from './extra';
import trainer from './trainer';
import tools from './tools';
import nutrition from './nutrition';
import run from './run';
import ciclismo from './ciclismo';
import treino from './treino';
import personal from './personal';
import nutricao2 from './nutricao2';
import hidratacao2 from './hidratacao2';
import social2 from './social2';
import corrida2 from './corrida2';
import amigos3 from './amigos3';
import sono from './sono';
import suplementos from './suplementos';
import jejum from './jejum';
import respiracao from './respiracao';
import respiracao2 from './respiracao2';
import injetavel from './injetavel';
import forca from './forca';
import aovivo from './aovivo';
import plurais from './plurais';
import caminhada from './caminhada';

export default { ...components, ...libs, ...pages, ...dates, ...extra, ...trainer, ...tools, ...nutrition, ...run, ...treino, ...personal, ...nutricao2, ...hidratacao2, ...social2, ...corrida2, ...amigos3, ...sono, ...suplementos, ...jejum, ...respiracao, ...respiracao2, ...injetavel, ...forca, ...aovivo, ...plurais, ...caminhada, ...ciclismo };
