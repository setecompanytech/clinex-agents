  /* ------------------------------------------------------------------ demonstração: catálogo das contas
     Tudo aqui é inventado e determinístico (mesma semente = mesmos números). O gerador trabalha por anúncio e por dia:
     gasto pelo orçamento (com pausas e mudanças feitas na demonstração), impressões, cliques, conversas e cada lead com nome,
     horário, atendimento, agendamento e pagamento. As conversas saem de um processo de Poisson "afinado" contra um teto fixo,
     então pausar ou mudar orçamento hoje só mexe do momento da mudança em diante (o passado não muda). */
  const DIAS = 180;
  const MIN = 6e4, HR = 36e5, DIA = 864e5;
  const OBJ = {
    conversas: { rot: 'Engajamento · conversas por mensagem', res: 'Conversas', cpm: 19, ctr: 1.4, lk: 0.72, cvr: 0.2, ql: 0.8, ag: 0.3 },
    cadastros: { rot: 'Cadastros · formulário instantâneo', res: 'Cadastros', cpm: 21, ctr: 1.3, lk: 0.8, cvr: 0.13, ql: 0.62, ag: 0.27 },
    alcance: { rot: 'Reconhecimento · alcance', res: 'Alcance', cpm: 6.5, ctr: 0.45, lk: 0.55, cvr: 0.035, ql: 0.55, ag: 0.25 },
    pesquisa: { rot: 'Rede de Pesquisa', res: 'Conversões', cpc: 2.4, ctr: 7.5, cvr: 0.12, ql: 0.9, ag: 0.42 },
    pmax: { rot: 'Performance Max', res: 'Conversões', cpc: 0.9, ctr: 1.6, cvr: 0.045, ql: 0.75, ag: 0.3 },
    video: { rot: 'Vídeo · YouTube', res: 'Conversões', cpm: 11, ctr: 0.35, lk: 1, cvr: 0.025, ql: 0.55, ag: 0.25 },
  };
  const FORMATO = { video: 'Vídeo', imagem: 'Imagem', carrossel: 'Carrossel', reels: 'Reels', stories: 'Stories', form: 'Formulário instantâneo', pesquisa: 'Anúncio responsivo de pesquisa', pmax: 'Grupo de recursos', youtube: 'Vídeo in-stream' };
  const CTA = { conversas: 'Enviar mensagem', cadastros: 'Cadastre-se', alcance: 'Saiba mais', video: 'Agendar', pesquisa: 'Agendar', pmax: 'Agendar' };
  const SITE = 'clinex-novo-site.vercel.app';

  const ESPEC = [
    { id: 'm1', p: 'meta', nome: 'Urologista · Conversas no WhatsApp', obj: 'conversas', esp: 'Urologia', ticket: 150, orc: 70, q: 1, lance: 'Maior volume', ini: 150,
      conj: [
        { n: 'Homens 40-65 · Belém e Ananindeua · bem-estar', A: 180000, w: 1.2, cvrF: 1.05, gen: 'M', idades: [40, 65] },
        { n: 'Homens 30-60 · raio de 15 km · Advantage+', A: 420000, w: 1, cpmF: 0.88, cvrF: 0.95, gen: 'M', idades: [30, 60] },
        { n: 'Mulheres 35-60 · cuidam da saúde da família', A: 150000, w: 0.6, cpmF: 1.05, cvrF: 0.8, gen: 'F', idades: [35, 60], obs: 'marido' },
      ],
      cri: [
        { f: 'video', n: 'Vídeo · Urologista explica o PSA (30 s)', arte: 'PSA alterado? Fale com um urologista', tit: 'Urologista em Belém', txt: 'Recebeu um resultado de PSA e ficou com dúvida? Converse com a equipe da Clinex pelo WhatsApp e agende uma consulta com urologista.', cor: ['#0b3d91', '#2f80ed'], q: 1.1, w: 1.4, fad: 0.32 },
        { f: 'imagem', n: 'Imagem · Consulta particular R$ 150', arte: 'Consulta com urologista · R$ 150', tit: 'Horários nesta semana', txt: 'Consulta particular com urologista, de segunda a sábado. Toque em Enviar mensagem e escolha um horário.', cor: ['#123b5c', '#1aa3a3'], q: 0.95, w: 1, fad: 0.08 },
        { f: 'carrossel', n: 'Carrossel · 4 sinais para procurar o urologista', arte: '4 sinais para procurar o urologista', tit: 'Informação que cuida', txt: 'Vontade de urinar com frequência, jato fraco, dor ou sangue na urina. Saiba quando marcar uma consulta e fale com a gente.', cor: ['#1d2b64', '#6a5acd'], q: 1.15, w: 1.2, fad: 0.05, ini: 45 },
      ] },
    { id: 'm2', p: 'meta', nome: 'Ginecologista · Conversas no WhatsApp', obj: 'conversas', esp: 'Ginecologia', ticket: 100, orc: 55, q: 0.85, lance: 'Meta de custo por resultado: R$ 12,00', ini: 120,
      conj: [
        { n: 'Mulheres 25-45 · Belém · maternidade e bem-estar', A: 260000, w: 1.2, cvrF: 1.05, gen: 'F', idades: [25, 45] },
        { n: 'Mulheres 18-35 · Advantage+', A: 380000, w: 1, cpmF: 0.9, cvrF: 0.85, gen: 'F', idades: [18, 35] },
        { n: 'Mulheres 45-60 · Advantage+', A: 140000, w: 0.7, gen: 'F', idades: [45, 60] },
      ],
      cri: [
        { f: 'video', n: 'Vídeo · Preventivo e ultrassom no mesmo lugar', arte: 'Preventivo e ultrassom no mesmo lugar', tit: 'Ginecologista em Belém', txt: 'Consulta ginecológica, preventivo e ultrassom com agendamento pelo WhatsApp. Fale com a equipe da Clinex.', cor: ['#8e2de2', '#e94584'], q: 1, w: 1.2, fad: 0.12 },
        { f: 'imagem', n: 'Imagem · Consulta ginecológica R$ 100', arte: 'Consulta ginecológica · R$ 100', tit: 'Atendimento acolhedor', txt: 'Consulta particular com ginecologista, com horários de manhã e à tarde. Agende pelo WhatsApp.', cor: ['#b24592', '#f15f79'], q: 0.9, w: 1, fad: 0.1 },
        { f: 'video', n: 'Vídeo · Depoimento de paciente', arte: 'Você sofre com cólica forte todo mês?', tit: 'Chega de sofrer', txt: 'Você sofre com cólica forte todo mês? A Joana também sofria até procurar a Clinex. Agende sua consulta.', cor: ['#c31432', '#240b36'], q: 1, w: 1, fad: 0, ini: 2, so: [0],
          rep: 'Política de atributos pessoais do Meta: o texto afirma que quem vê o anúncio tem uma condição de saúde ("Você sofre com..."). Reescreva sem falar diretamente da condição da pessoa.' },
      ] },
    { id: 'm3', p: 'meta', nome: 'Dermatologista · Conversas no WhatsApp', obj: 'conversas', esp: 'Dermatologia', ticket: 100, orc: 55, orcAntes: [[20, 45]], q: 1.25, lance: 'Maior volume', ini: 170,
      conj: [
        { n: 'Mulheres 25-50 · cuidados com a pele', A: 300000, w: 1.4, cvrF: 1.12, gen: 'F', idades: [25, 50] },
        { n: 'Todos 18-45 · Advantage+', A: 520000, w: 1, cpmF: 0.86, cvrF: 0.95, gen: 'T', idades: [18, 45] },
        { n: 'Semelhante 1% · pacientes da Clinex', A: 85000, w: 0.8, cpmF: 1.1, cvrF: 1.3, gen: 'T', idades: [22, 60] },
      ],
      cri: [
        { f: 'reels', n: 'Reels · Manchas no rosto: quando procurar', arte: 'Manchas no rosto: quando procurar o dermatologista', tit: 'Dermatologista em Belém', txt: 'Manchas, acne ou queda de cabelo: uma avaliação com dermatologista ajuda a entender a causa. Fale com a Clinex pelo WhatsApp.', cor: ['#c06c84', '#f8b195'], q: 1.25, w: 1.5, fad: 0.15 },
        { f: 'imagem', n: 'Imagem · Consulta dermatológica R$ 100', arte: 'Consulta com dermatologista · R$ 100', tit: 'Agende pelo WhatsApp', txt: 'Consulta particular com dermatologista em Belém. Horários de segunda a sábado.', cor: ['#355c7d', '#6c5b7b'], q: 1, w: 1, fad: 0.1 },
        { f: 'carrossel', n: 'Carrossel · Acne adulta: o que avaliar', arte: 'Acne depois dos 25: o que avaliar', tit: 'Informação de qualidade', txt: 'Acne adulta tem causas diferentes da acne da adolescência. Veja o que é avaliado na consulta e converse com a nossa equipe.', cor: ['#ee9ca7', '#b06ab3'], q: 1.1, w: 1.1, fad: 0.05, ini: 30 },
      ] },
    { id: 'm4', p: 'meta', nome: 'Check-up completo · Conversas', obj: 'conversas', esp: 'Check-up', ticket: 60, extra: 1.6, orc: 45, q: 1.1, lance: 'Maior volume', ini: 100,
      conj: [
        { n: 'Todos 35-65 · Belém e Ananindeua', A: 600000, w: 1.3, cpmF: 0.9, gen: 'T', idades: [35, 65] },
        { n: 'Profissionais · interesses RH e gestão', A: 90000, w: 0.7, cpmF: 1.15, cvrF: 1.1, gen: 'T', idades: [28, 55] },
      ],
      cri: [
        { f: 'imagem', n: 'Imagem · Check-up em uma manhã', arte: 'Check-up completo em uma manhã', tit: 'Consulta e exames no mesmo lugar', txt: 'Consulta, exames de sangue e de imagem organizados para você resolver tudo em uma manhã. Fale com a Clinex pelo WhatsApp.', cor: ['#11998e', '#38ef7d'], q: 1.05, w: 1.3, fad: 0.14 },
        { f: 'video', n: 'Vídeo · Como funciona o check-up', arte: 'Como funciona o check-up da Clinex', tit: 'Passo a passo', txt: 'Veja em 40 segundos como funciona o check-up: agendamento, coleta, exames e retorno com o médico.', cor: ['#0f9b8e', '#1e3c72'], q: 1, w: 1, fad: 0.1 },
        { f: 'stories', n: 'Stories · Agende pelo WhatsApp', arte: 'Seu check-up começa com uma mensagem', tit: 'Toque para conversar', txt: 'Fale com a equipe e monte o seu check-up.', cor: ['#134e5e', '#71b280'], q: 0.95, w: 0.8, fad: 0.2 },
      ] },
    { id: 'm5', p: 'meta', nome: 'Endocrinologista infantil · Conversas', obj: 'conversas', esp: 'Endocrinologia pediátrica', ticket: 250, orc: 45, orcAntes: [[35, 35]], q: 1, lance: 'Maior volume', ini: 160, pais: true,
      conj: [
        { n: 'Mães e pais 25-45 · Belém', A: 210000, w: 1.3, cvrF: 1.08, gen: 'T', fem: 0.8, idades: [25, 45] },
        { n: 'Pais 25-50 · Advantage+', A: 330000, w: 1, cpmF: 0.9, cvrF: 0.92, gen: 'T', idades: [25, 50] },
      ],
      cri: [
        { f: 'video', n: 'Vídeo · Crescimento infantil: quando avaliar', arte: 'Crescimento infantil: quando avaliar', tit: 'Endocrinologista pediátrica', txt: 'Altura, peso e puberdade fora do esperado merecem uma avaliação. Converse com a equipe da Clinex e agende com endocrinologista pediátrica.', cor: ['#f7971e', '#ffd200'], q: 1.15, w: 1.4, fad: 0.12 },
        { f: 'carrossel', n: 'Carrossel · Altura, peso e puberdade', arte: 'Altura, peso e puberdade: o que observar', tit: 'Guia para pais', txt: 'Um guia rápido para pais e mães: sinais que valem uma consulta com endocrinologista pediátrica.', cor: ['#ff9966', '#ff5e62'], q: 1.05, w: 1, fad: 0.06 },
        { f: 'imagem', n: 'Imagem · Consulta R$ 250', arte: 'Endocrinologista pediátrica · R$ 250', tit: 'Agende pelo WhatsApp', txt: 'Consulta particular com endocrinologista pediátrica em Belém. Fale com a gente e veja os horários.', cor: ['#f46b45', '#eea849'], q: 0.95, w: 0.9, fad: 0.1 },
      ] },
    { id: 'm6', p: 'meta', nome: 'Cardiologia · Cadastros (formulário)', obj: 'cadastros', esp: 'Cardiologia', ticket: 180, orc: 35, q: 0.95, lance: 'Maior volume', ini: 6,
      conj: [
        { n: 'Todos 45-70 · Advantage+', A: 380000, w: 1, gen: 'T', idades: [45, 70] },
        { n: 'Semelhante 2% · pacientes da Clinex', A: 160000, w: 0.8, cvrF: 1.15, gen: 'T', idades: [40, 70] },
      ],
      cri: [
        { f: 'form', n: 'Formulário · Avaliação cardiológica', arte: 'Avaliação cardiológica com eletrocardiograma', tit: 'Cadastre-se e a Clinex liga para você', txt: 'Deixe seu nome e telefone: a equipe da Clinex entra em contato para agendar a avaliação com cardiologista e o eletrocardiograma.', cor: ['#cb2d3e', '#ef473a'], q: 1, w: 1.2, fad: 0.05 },
        { f: 'video', n: 'Vídeo · Pressão alta costuma não dar sinais', arte: 'Pressão alta costuma não dar sinais', tit: 'Avaliação cardiológica', txt: 'A pressão alta costuma não dar sinais. Uma avaliação periódica com cardiologista ajuda a acompanhar o coração. Cadastre-se.', cor: ['#8e0e00', '#1f1c18'], q: 1.05, w: 1, fad: 0.05 },
      ] },
    { id: 'm7', p: 'meta', nome: 'Remarketing · quem já interagiu', obj: 'conversas', esp: 'Várias', ticket: 130, orc: 20, q: 1.55, lance: 'Maior volume', ini: 175, rmk: true,
      conj: [
        { n: 'Interagiu no Instagram · 90 dias', A: 14000, w: 1, cpmF: 1.5, gen: 'T', idades: [18, 65] },
        { n: 'Visitou o site · 30 dias', A: 6000, w: 0.8, cpmF: 1.7, cvrF: 1.1, gen: 'T', idades: [18, 65] },
        { n: 'Conversou no WhatsApp e não agendou · 60 dias', A: 3200, w: 0.6, cpmF: 1.9, cvrF: 1.35, gen: 'T', idades: [18, 70] },
      ],
      cri: [
        { f: 'imagem', n: 'Imagem · Ficou alguma dúvida?', arte: 'Ficou alguma dúvida? A gente ajuda', tit: 'Sua consulta na Clinex', txt: 'Ficou alguma dúvida sobre a consulta? Mande uma mensagem e veja os horários desta semana.', cor: ['#4568dc', '#b06ab3'], q: 1.05, w: 1.3, fad: 0.3 },
        { f: 'carrossel', n: 'Carrossel · Especialidades da Clinex', arte: 'Urologia, ginecologia, dermatologia e mais', tit: 'Especialidades', txt: 'Conheça as especialidades da Clinex e fale com a equipe pelo WhatsApp.', cor: ['#2b5876', '#4e4376'], q: 1, w: 1, fad: 0.22 },
        { f: 'stories', n: 'Stories · Horários desta semana', arte: 'Horários abertos esta semana', tit: 'Toque para ver', txt: 'Veja os horários desta semana.', cor: ['#0f2027', '#2c5364'], q: 1.1, w: 0.9, fad: 0.28 },
      ] },
    { id: 'm8', p: 'meta', nome: 'Reconhecimento · Marca Clinex', obj: 'alcance', esp: 'Institucional', ticket: 130, orc: 15, q: 0.9, lance: 'Maior alcance', ini: 178,
      conj: [{ n: 'Belém e Ananindeua · 25-65 · alcance', A: 1200000, w: 1, gen: 'T', idades: [25, 65] }],
      cri: [
        { f: 'video', n: 'Vídeo · Conheça a Clinex (15 s)', arte: 'Conheça a Clinex', tit: 'Clínica em Belém', txt: 'Especialistas, exames e atendimento humano em um só lugar. Conheça a Clinex.', cor: ['#e11d48', '#7c1d4a'], q: 1, w: 1.2, fad: 0.1 },
        { f: 'reels', n: 'Reels · Bastidores da clínica', arte: 'Bastidores da Clinex', tit: 'Quem cuida de você', txt: 'Um dia na Clinex: recepção, consultórios e a equipe que cuida de você.', cor: ['#41295a', '#2f0743'], q: 1.05, w: 1, fad: 0.08 },
      ] },
    { id: 'm9', p: 'meta', nome: 'Pediatria · Conversas', obj: 'conversas', esp: 'Pediatria', ticket: 180, orc: 30, q: 0.72, lance: 'Maior volume', ini: 90, pausa: 12, pais: true,
      conj: [{ n: 'Mães 22-40 · Belém', A: 200000, w: 1, gen: 'T', fem: 0.88, idades: [22, 40] }],
      cri: [
        { f: 'imagem', n: 'Imagem · Pediatra em Belém', arte: 'Pediatra em Belém · R$ 180', tit: 'Consulta pediátrica', txt: 'Consulta com pediatra e orientação para a rotina do seu filho. Fale com a equipe pelo WhatsApp.', cor: ['#36d1dc', '#5b86e5'], q: 0.9, w: 1, fad: 0.15 },
        { f: 'video', n: 'Vídeo · Primeira consulta com o pediatra', arte: 'Primeira consulta: o que levar', tit: 'Guia para pais', txt: 'Caderneta de vacinação, exames e suas dúvidas: veja como se preparar para a primeira consulta.', cor: ['#00b4db', '#0083b0'], q: 0.95, w: 1, fad: 0.12 },
      ] },
    { id: 'g1', p: 'google', nome: 'Pesquisa · Urologista Belém', obj: 'pesquisa', esp: 'Urologia', ticket: 150, orc: 55, q: 1, lance: 'Maximizar conversões', ini: 140, dem: 1.3, isR: 0.2,
      conj: [
        { n: 'Urologista (genérico)', w: 1.3, kws: ['urologista belém|f|8|1.1', 'urologista em belém|e|9|1.2', 'urologista|a|5|0.6', 'consulta urologista|f|7|1', 'urologista particular|f|8|1.15'] },
        { n: 'Próstata e PSA', w: 0.9, kws: ['exame de próstata belém|f|7|1', 'psa alterado|f|6|0.8', 'vasectomia belém|f|8|0.9', 'urologista perto de mim|a|6|0.9'] },
      ],
      cri: [{ f: 'pesquisa', n: 'Anúncio responsivo · Urologista', forca: 'Boa', caminho: 'urologia', q: 1, w: 1,
        tits: ['Urologista em Belém', 'Consulta Particular R$ 150', 'Agende pelo WhatsApp', 'Horários Nesta Semana', 'Clinex · Clínica em Belém', 'Exames no Mesmo Lugar'],
        descs: ['Consulta particular com urologista. Agende pelo WhatsApp em poucos minutos.', 'Exames e retorno no mesmo lugar. Atendimento de segunda a sábado.', 'Equipe pronta para tirar suas dúvidas e encontrar um horário.'] }] },
    { id: 'g2', p: 'google', nome: 'Pesquisa · Ultrassonografia', obj: 'pesquisa', esp: 'Ultrassonografia', ticket: 180, orc: 45, orcAntes: [[60, 35]], q: 1.05, lance: 'CPA desejado: R$ 25,00', ini: 165, dem: 1.05, isR: 0.25,
      conj: [
        { n: 'Ultrassom geral', w: 1.1, kws: ['ultrassom belém|f|8|1', 'ultrassonografia belém|f|8|1', 'ultrassom abdominal total preço|f|7|1.15', 'ultrassom|a|4|0.45'] },
        { n: 'Ultrassom obstétrico e morfológico', w: 1, kws: ['ultrassom obstétrico belém|f|9|1.2', 'ultrassom morfológico|f|7|1.1', 'ultrassom 3d belém|e|8|1.05', 'ultrassom transvaginal belém|f|8|1'] },
      ],
      cri: [{ f: 'pesquisa', n: 'Anúncio responsivo · Ultrassom', forca: 'Excelente', caminho: 'ultrassom', q: 1.05, w: 1,
        tits: ['Ultrassom em Belém', 'Ultrassom Obstétrico', 'Morfológico e 3D', 'Agende pelo WhatsApp', 'Clinex · Exames de Imagem', 'Laudo Rápido'],
        descs: ['Ultrassonografia geral, obstétrica e transvaginal com agendamento rápido.', 'Laudo no mesmo dia na maioria dos exames. Fale com a equipe.'] }] },
    { id: 'g3', p: 'google', nome: 'Pesquisa · Marca Clinex', obj: 'pesquisa', esp: 'Várias', ticket: 130, orc: 15, q: 1.6, agB: 0.5, cpcB: 0.55, ctrB: 26, cvrB: 0.3, lance: 'Parcela de impressões desejada: topo da página, 95%', ini: 180, dem: 0.62, isR: 0.06, marca: true,
      conj: [{ n: 'Clinex (marca)', w: 1, kws: ['clinex|e|10|1', 'clinex belém|f|10|1', 'clínica clinex|f|10|1', 'clinex telefone|f|9|0.9', 'clinex agendamento|a|8|1'] }],
      cri: [{ f: 'pesquisa', n: 'Anúncio responsivo · Clinex', forca: 'Excelente', caminho: '', q: 1, w: 1,
        tits: ['Clinex · Site Oficial', 'Agende pelo WhatsApp', 'Especialistas e Exames', 'Clínica em Belém'],
        descs: ['Agende consultas e exames na Clinex. Atendimento de segunda a sábado.', 'Fale com a equipe pelo WhatsApp ou ligue para a clínica.'] }] },
    { id: 'g4', p: 'google', nome: 'Performance Max · Consultas e exames', obj: 'pmax', esp: 'Várias', ticket: 140, orc: 60, q: 0.95, lance: 'Maximizar conversões', ini: 9,
      conj: [{ n: 'Grupo de recursos · Consultas especializadas', A: 900000, w: 1.2 }, { n: 'Grupo de recursos · Exames de imagem', A: 700000, w: 1 }],
      cri: [
        { f: 'pmax', n: 'Recursos · Consultas especializadas', forca: 'Boa', so: [0], arte: 'Especialistas em Belém', tit: 'Consultas na Clinex', txt: 'Urologia, ginecologia, dermatologia e mais. Agende pelo WhatsApp.', cor: ['#e11d48', '#9f1239'], q: 1, w: 1,
          tits: ['Especialistas em Belém', 'Agende pelo WhatsApp', 'Consultas Particulares'], descs: ['Consultas com especialistas e exames no mesmo lugar.'] },
        { f: 'pmax', n: 'Recursos · Exames de imagem', forca: 'Média', so: [1], arte: 'Ultrassom e exames de imagem', tit: 'Exames na Clinex', txt: 'Ultrassonografia e exames de imagem com laudo rápido.', cor: ['#0ea5e9', '#1e3a8a'], q: 0.95, w: 1,
          tits: ['Exames de Imagem', 'Ultrassom em Belém'], descs: ['Agende seu exame de imagem na Clinex.'] },
      ] },
    { id: 'g5', p: 'google', nome: 'Pesquisa · Ginecologista', obj: 'pesquisa', esp: 'Ginecologia', ticket: 100, orc: 35, q: 0.7, lance: 'Maximizar cliques', ini: 70, dem: 1.09, isR: 0.43,
      conj: [{ n: 'Ginecologista', w: 1, kws: ['ginecologista belém|f|4|0.9', 'ginecologista|a|3|0.5', 'consulta ginecologista|f|5|0.9', 'ginecologista particular belém|e|6|1.1', 'preventivo belém|f|5|0.8'] }],
      cri: [{ f: 'pesquisa', n: 'Anúncio responsivo · Ginecologista', forca: 'Fraca', caminho: 'gineco', q: 0.8, w: 1, tits: ['Ginecologista', 'Clínica em Belém', 'Agende Já'], descs: ['Consulta com ginecologista.'] }] },
    { id: 'g6', p: 'google', nome: 'YouTube · Vídeo institucional', obj: 'video', esp: 'Institucional', ticket: 130, orc: 12, q: 0.9, lance: 'CPV máximo: R$ 0,08', ini: 120, fim: 40,
      conj: [{ n: 'Belém · 25-65 · saúde e bem-estar', A: 800000, w: 1 }],
      cri: [{ f: 'youtube', n: 'Vídeo · Conheça a Clinex (30 s)', arte: 'Conheça a Clinex', tit: 'Clinex · Clínica em Belém', txt: 'Especialistas e exames em um só lugar.', cor: ['#e11d48', '#111827'], q: 0.95, w: 1, fad: 0.1 }] },
  ];

  /* perfis de público, posicionamentos, bairros, equipe */
  const FAIXAS = [['18-24', 18, 24], ['25-34', 25, 34], ['35-44', 35, 44], ['45-54', 45, 54], ['55-64', 55, 64], ['65+', 65, 85]];
  const FX_PESO = [0.6, 1, 1.15, 1.1, 0.95, 0.6], FX_CONV = [0.6, 0.9, 1.1, 1.2, 1.15, 0.95];
  const POSIC = {
    meta: [['Feed do Instagram', 0.34, 1.1], ['Stories do Instagram', 0.22, 0.85], ['Reels do Instagram', 0.18, 0.75], ['Feed do Facebook', 0.16, 1.25], ['Stories e Reels do Facebook', 0.06, 0.8], ['Audience Network', 0.04, 0.35]],
    pesquisa: [['Pesquisa Google', 0.88, 1.05], ['Parceiros de pesquisa', 0.12, 0.6]],
    pmax: [['Pesquisa Google', 0.32, 1.3], ['Google Maps', 0.07, 1.6], ['YouTube', 0.16, 0.6], ['Display', 0.3, 0.55], ['Discover', 0.1, 0.9], ['Gmail', 0.05, 0.8]],
    video: [['YouTube', 1, 1]],
  };
  const DISP = { meta: [['Celular', 0.93, 1], ['Computador', 0.04, 0.9], ['Tablet', 0.03, 0.8]], google: [['Celular', 0.76, 1], ['Computador', 0.21, 1.25], ['Tablet', 0.03, 0.8]] };
  const BAIRROS = [['Umarizal', 1, 1.25], ['Nazaré', 0.9, 1.25], ['Batista Campos', 0.9, 1.2], ['Marco', 1.4, 1.1], ['Pedreira', 1.3, 1.05], ['Cremação', 0.9, 1], ['Jurunas', 1.3, 0.9], ['Guamá', 1.5, 0.8], ['Marambaia', 1.2, 0.9], ['Sacramenta', 1.1, 0.95], ['Telégrafo', 0.8, 0.95], ['Souza', 0.7, 1.05], ['São Brás', 0.7, 1.15], ['Reduto', 0.5, 1.2], ['Cidade Velha', 0.6, 1.05], ['Fátima', 0.5, 1.1], ['Canudos', 0.6, 1], ['Icoaraci', 1.2, 0.7], ['Coqueiro (Ananindeua)', 1.2, 0.8], ['Cidade Nova (Ananindeua)', 1.3, 0.85], ['Centro (Ananindeua)', 0.9, 0.8], ['Marituba', 0.9, 0.6], ['Benevides', 0.5, 0.5]];
  const EQUIPE = [{ nome: 'Ana Paula', peso: 0.3, f: 1.12, cor: '#db2777' }, { nome: 'Bruna', peso: 0.27, f: 1, cor: '#7c3aed' }, { nome: 'Carla', peso: 0.25, f: 0.95, cor: '#0891b2' }, { nome: 'Diego', peso: 0.18, f: 0.8, cor: '#b45309' }];
  const IA_NOME = 'Amanda (IA)';
  const ORIGEM = { conversas: [['WhatsApp', 1]], cadastros: [['Formulário', 1]], alcance: [['WhatsApp', 0.8], ['Formulário', 0.2]], pesquisa: [['WhatsApp', 0.5], ['Ligação', 0.35], ['Formulário', 0.15]], pmax: [['WhatsApp', 0.45], ['Ligação', 0.3], ['Formulário', 0.25]], video: [['WhatsApp', 0.5], ['Formulário', 0.4], ['Ligação', 0.1]] };
  const MOTIVOS = ['Preço', 'Sem resposta', 'Convênio', 'Horário', 'Distância', 'Só pesquisando', 'Fora do perfil', 'Faltou', 'Outro'];
  const MOT_P = { meta: [0.2, 0.32, 0.1, 0.1, 0.06, 0.22], google: [0.27, 0.14, 0.24, 0.14, 0.08, 0.13] };
  const NF = 'Maria José,Ana Clara,Francisca,Antônia,Adriana,Juliana,Márcia,Fernanda,Patrícia,Aline,Sandra,Camila,Rosângela,Luana,Larissa,Raimunda,Tatiane,Vanessa,Débora,Elaine,Gabriela,Jéssica,Kátia,Lúcia,Mariana,Natália,Priscila,Renata,Simone,Thaís,Viviane,Bianca,Cláudia,Daniela,Eliane,Helena,Ingrid,Joana,Leila,Mônica,Rafaela,Sabrina'.split(',');
  const NM = 'José Carlos,João Paulo,Antônio,Francisco,Carlos Eduardo,Paulo,Pedro Henrique,Lucas,Luiz,Marcos,Raimundo,Rafael,Ricardo,Rodrigo,Sérgio,Thiago,Vinícius,Wellington,André,Bruno,Daniel,Edson,Fábio,Gustavo,Hélio,Igor,Jorge,Leandro,Márcio,Nilson,Otávio,Roberto,Sebastião,Valdir,Wagner,Manoel'.split(',');
  const SOB = 'Silva,Santos,Oliveira,Souza,Lima,Pereira,Costa,Rodrigues,Almeida,Nascimento,Ferreira,Alves,Carvalho,Gomes,Martins,Barbosa,Ribeiro,Monteiro,Cardoso,Pinheiro,Rocha,Moraes,Farias,Tavares,Corrêa,Quaresma,Maia,Batista,Sarmento,Lobato,Brito,Cunha,Leão,Pantoja,Baía,Furtado,Vasconcelos,Sena,Miranda,Assunção'.split(',');
  const DOW = [0.74, 1.12, 1.1, 1.06, 1.03, 0.97, 0.82];
  const MES_CPM = [0.92, 0.94, 1, 1, 1.02, 1, 0.98, 1, 1.02, 1.06, 1.22, 1.16];
  const HORA = [0.6, 0.35, 0.2, 0.15, 0.15, 0.3, 0.9, 2.2, 3.6, 4.6, 5.2, 5.4, 4.6, 4.4, 5, 5.2, 5, 4.6, 4.4, 5.2, 5.6, 5, 3.4, 1.6];
  const HORA_T = soma(HORA);
  const HORA_C = [0];
  HORA.forEach((v, i) => HORA_C.push(HORA_C[i] + v / HORA_T));

  /* ------------------------------------------------------------------ aleatório com semente */
  function rng(s) { let a = s >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function semente(txt) { let h = 2166136261; const s = String(txt); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  const normalU = (a, b) => Math.sqrt(-2 * Math.log(1 - a)) * Math.cos(2 * Math.PI * b);
  const ruido = (r, sd) => Math.exp(sd * normalU(r(), r()) - (sd * sd) / 2);
  function poisson(r, l) { if (!(l > 0)) return 0; if (l > 40) return Math.max(0, Math.round(l + Math.sqrt(l) * normalU(r(), r()))); const L = Math.exp(-l); let k = 0, p = r(); while (p > L) { k++; p *= r(); } return k; }
  function sortearU(u, pesos) { let t = 0; for (const p of pesos) t += p; let x = u * t; for (let i = 0; i < pesos.length; i++) { x -= pesos[i]; if (x < 0) return i; } return pesos.length - 1; }
  const pegarU = (u, arr) => arr[Math.min(arr.length - 1, Math.floor(u * arr.length))];

  /* ------------------------------------------------------------------ relógio de Belém (UTC-3, sem horário de verão) */
  const tod = (ms) => (((ms - 3 * HR) % DIA) + DIA) % DIA;
  const dowDe = (ms) => new Date(ms - 3 * HR).getUTCDay();
  const cumEm = (ms) => { const x = tod(ms) / HR; const h = Math.min(23, Math.floor(x)); return HORA_C[h] + (HORA[h] / HORA_T) * (x - h); };
  const fracEntre = (s, e, d0) => (e >= d0 + DIA ? 1 : cumEm(e)) - (s <= d0 ? 0 : cumEm(s));
  function tempoDe(d0, u) { let h = 0; while (h < 23 && HORA_C[h + 1] <= u) h++; return d0 + (h + (u - HORA_C[h]) / (HORA[h] / HORA_T)) * HR; }
  function abertoEm(t) { const d = dowDe(t), h = tod(t) / HR; return d >= 1 && d <= 5 ? h >= 8 && h < 19 : d === 6 ? h >= 8 && h < 12 : false; }
  function proxAbertura(t) { let d0 = t - tod(t); for (let i = 0; i < 5; i++) { const ab = d0 + 8 * HR; if (dowDe(ab) !== 0 && ab > t) return ab; d0 += DIA; } return t + HR; }
  function horarioConsulta(base, u) { let d0 = base - tod(base); for (let i = 0; i < 7; i++) { const d = dowDe(d0 + 12 * HR); if (d !== 0) { const ult = d === 6 ? 11.5 : 17.5; return d0 + (8 + Math.floor(u * ((ult - 8) * 2 + 1)) / 2) * HR; } d0 += DIA; } return base; }

  /* ------------------------------------------------------------------ estrutura (campanhas > conjuntos/grupos > anúncios > palavras) */
  let CAMPS = [], CONJS = [], ADS = [], KWS = [], POR = {};
  const quem = (id) => EQUIPE[semente(id) % EQUIPE.length].nome;
  const fmtPalavra = (t, tipo) => (tipo === 'e' ? '[' + t + ']' : tipo === 'f' ? '"' + t + '"' : t);
  const fem = (x, f, m) => (x.tipo === 'campanha' ? f : m);
  function montarTermos(kw, r, marca) {
    const T = (texto, peso, conv, lixo) => kw.termos.push({ tipo: 'termo', id: kw.id + 't' + (kw.termos.length + 1), texto, peso: peso * (0.75 + 0.5 * r()), conv, lixo: !!lixo, kw });
    const t = kw.texto, nucleo = t.split(' ')[0];
    T(t, 1, 1);
    if (kw.corresp === 'e') return;
    if (kw.corresp === 'f') {
      T(t + ' preço', 0.4, 1.15); T('agendar ' + t, 0.25, 1.2); T(t + ' sábado', 0.18, 0.9); T(t + ' unimed', 0.12, 0.15, true); T(t + ' sus', 0.1, 0, true);
      return;
    }
    if (!t.includes('belém')) T(t + ' belém', 0.5, 1.1);
    T(t + ' particular', 0.25, 1.1); T('onde fazer ' + t, 0.2, 0.9);
    if (marca) { T(nucleo + ' vagas', 0.22, 0, true); T(nucleo + ' trabalhe conosco', 0.15, 0, true); return; }
    T('curso de ' + nucleo, 0.3, 0, true); T(nucleo + ' sus', 0.28, 0.05, true); T(nucleo + ' gratuito', 0.2, 0, true); T('vaga ' + nucleo, 0.16, 0, true);
  }
  function montarEstrutura() {
    CAMPS = []; CONJS = []; ADS = []; KWS = []; POR = {};
    const hoje = hojeISO();
    const atras = (dias, h) => inicioDia(somaDias(hoje, -dias)) + h * HR;
    for (const e of ESPEC.concat(O.novas || [])) {
      const novo = !!e.em;
      const ed = O.edits[e.id] || {};
      const c = { tipo: 'campanha', id: e.id, p: e.p, e, novo, nome: ed.nome || e.nome, obj: e.obj, esp: e.esp, ticket: e.ticket, extra: e.extra || 1, orc0: e.orc, q: e.q || 1, lance: ed.lance || e.lance,
        iniMs: novo ? e.em : atras(e.ini, 9), fimMs: e.fim != null ? atras(e.fim, 23.99) : null, pausaMs: e.pausa != null ? atras(e.pausa, 15.6) : null,
        dem: e.p === 'google' && e.dem ? e.dem : Infinity, conj: [], ads: [], orcSpec: [] };
      const antes = (e.orcAntes || []).slice().sort((a, b) => b[0] - a[0]);
      if (antes.length) { c.orcSpec.push({ em: c.iniMs, v: antes[0][1] }); antes.forEach((x, i) => c.orcSpec.push({ em: atras(x[0], 10.25), v: i + 1 < antes.length ? antes[i + 1][1] : e.orc })); }
      else c.orcSpec.push({ em: c.iniMs, v: e.orc });
      c.orcMax = Math.max(...c.orcSpec.map((x) => x.v));
      CAMPS.push(c); POR[c.id] = c;
      e.conj.forEach((sj, i) => {
        const id = e.id + 'c' + (i + 1);
        const g = sj.gen || 'T';
        const cj = { tipo: 'conjunto', id, p: e.p, camp: c, e: sj, nome: (O.edits[id] || {}).nome || sj.n, A: sj.A || null, w: sj.w || 1, cpmF: sj.cpmF || 1, cvrF: sj.cvrF || 1, cpcF: 1, ctrF: 1,
          gen: g, fem: sj.fem != null ? sj.fem : g === 'M' ? 0.02 : g === 'F' ? 0.98 : e.p === 'google' ? 0.58 : 0.6, idades: sj.idades || [18, 70], iniMs: c.iniMs, ads: [], kws: [], kf0: 1 };
        cj.fx = FAIXAS.map((f, b) => FX_PESO[b] * Math.max(0, Math.min(f[2], cj.idades[1]) - Math.max(f[1], cj.idades[0]) + 1) / (f[2] - f[1] + 1));
        cj.fxL = cj.fx.map((v, b) => v * FX_CONV[b]);
        (sj.kws || []).forEach((s, k) => {
          const [texto, tipo, qs, cvF] = s.split('|');
          const r = rng(semente(id + texto));
          const Q = Number(qs);
          const kw = { tipo: 'palavra', id: id + 'k' + (k + 1), p: 'google', conj: cj, camp: c, texto, corresp: tipo, qs: Q, cvF: Number(cvF) || 1, vol: { e: 0.55, f: 1, a: 1.7 }[tipo] * (0.7 + 0.6 * r()), ctrF: 0.6 + Q * 0.08, cpcF: 1.35 - 0.07 * Q, termos: [], iniMs: c.iniMs };
          kw.nome = fmtPalavra(texto, tipo);
          montarTermos(kw, r, e.marca);
          cj.kws.push(kw); KWS.push(kw); POR[kw.id] = kw;
        });
        if (cj.kws.length) {
          const tv = soma(cj.kws, (k) => k.vol);
          cj.cpcF = soma(cj.kws, (k) => k.vol * k.cpcF) / tv; cj.ctrF = soma(cj.kws, (k) => k.vol * k.ctrF) / tv;
          cj.kf0 = 1; cj.kf0 = fatorPalavras(cj, -Infinity, true);
        }
        c.conj.push(cj); CONJS.push(cj); POR[id] = cj;
        e.cri.forEach((cr, k) => {
          if (cr.so && !cr.so.includes(i)) return;
          const aid = id + 'a' + (k + 1);
          const ea = O.edits[aid] || {};
          const r = rng(semente(aid));
          const ini = novo ? e.em + 90000 : cr.ini != null && cr.ini < e.ini ? atras(cr.ini, 11) : c.iniMs;
          const ad = { tipo: 'anuncio', id: aid, p: e.p, camp: c, conj: cj, cr, nome: ea.nome || cr.n, f: cr.f, arte: ea.arte || cr.arte || '', tit: ea.tit || cr.tit || '', txt: ea.txt || cr.txt || '', cta: CTA[e.obj] || 'Saiba mais',
            cor: cr.cor || ['#e11d48', '#7c1d4a'], tits: cr.tits || [], descs: cr.descs || [], forca: cr.forca || '', caminho: cr.caminho || '', rep: cr.rep || '',
            q: (cr.q || 1) * (0.92 + 0.16 * r()), w: cr.w || 1, fad: cr.fad || 0, iniMs: ini };
          ad.ws = ad.w * cj.w;
          cj.ads.push(ad); c.ads.push(ad); ADS.push(ad); POR[aid] = ad;
        });
      });
    }
  }

  /* ------------------------------------------------------------------ estado no tempo (liga/desliga, orçamento, palavras, negativas) */
  function chaveEm(x, t) {
    let v = !(x.pausaMs && t >= x.pausaMs);
    const ev = x.tipo === 'palavra' ? O.kwStatus[x.id] : O.status[x.id];
    if (ev) for (const e of ev) if (e.em <= t) v = e.v;
    return v;
  }
  const chave = (x) => chaveEm(x, Date.now());
  function reprovadoEm(ad, t) { if (!ad.rep) return false; const cor = (O.edits[ad.id] || {}).corrigido; return !(cor && t >= cor + 90000); }
  function ativoEm(x, t) { return t >= x.iniMs && !(x.fimMs && t >= x.fimMs) && chaveEm(x, t) && !(x.tipo === 'anuncio' && reprovadoEm(x, t)); }
  function orcEm(c, t) { let v = c.orcSpec[0].v; for (const e of c.orcSpec) if (e.em <= t) v = e.v; for (const e of O.orc[c.id] || []) if (e.em <= t) v = e.v; return v; }
  const orcDe = (c) => orcEm(c, Date.now());
  function casaNegativa(n, termo) {
    const a = ' ' + semAcento(termo).trim() + ' ', b = semAcento(n.texto).trim();
    if (!b) return false;
    if (n.corresp === 'e') return a.trim() === b;
    if (n.corresp === 'f') return a.includes(' ' + b + ' ');
    return b.split(/\s+/).every((w) => a.includes(' ' + w + ' '));
  }
  function bloqueado(tm, t) { for (const n of O.negativas) { if (n.em > t || (n.ate && n.ate <= t)) continue; if (n.camp !== 'conta' && n.camp !== tm.kw.camp.id) continue; if (casaNegativa(n, tm.texto)) return n; } return null; }
  /* qualidade média das buscas que ainda chegam ao grupo (1 = como sempre foi; 0 = nenhuma palavra ativa) */
  function fatorPalavras(cj, t, todas) {
    let num = 0, den = 0;
    for (const k of cj.kws) {
      if (!todas && !chaveEm(k, t)) continue;
      let tp = 0, tc = 0;
      for (const tm of k.termos) { if (!todas && bloqueado(tm, t)) continue; tp += tm.peso; tc += tm.peso * tm.conv; }
      if (!tp) continue;
      const w = k.vol * k.ctrF;
      num += w * k.cvF * (tc / tp); den += w;
    }
    return den ? num / den / cj.kf0 : 0;
  }
  function cortesDe(c) {
    const ts = [c.iniMs, c.fimMs, c.pausaMs];
    c.orcSpec.forEach((e) => ts.push(e.em));
    (O.orc[c.id] || []).forEach((e) => ts.push(e.em));
    (O.status[c.id] || []).forEach((e) => ts.push(e.em));
    for (const cj of c.conj) { ts.push(cj.iniMs); (O.status[cj.id] || []).forEach((e) => ts.push(e.em)); for (const k of cj.kws) (O.kwStatus[k.id] || []).forEach((e) => ts.push(e.em)); }
    for (const ad of c.ads) { ts.push(ad.iniMs); (O.status[ad.id] || []).forEach((e) => ts.push(e.em)); const cor = (O.edits[ad.id] || {}).corrigido; if (cor) ts.push(cor + 90000); }
    if (c.p === 'google') O.negativas.forEach((n) => { if (n.camp === c.id || n.camp === 'conta') { ts.push(n.em); if (n.ate) ts.push(n.ate); } });
    return [...new Set(ts.filter((x) => x != null && isFinite(x)))].sort((a, b) => a - b);
  }

  /* ------------------------------------------------------------------ gerador */
  const MET = ['g', 'im', 'cl', 'lk', 'cv', 'ql', 'ag', 'ap', 'cp', 'pg', 'rc', 'pj'];
  const MET_LEAD = ['cv', 'ql', 'ag', 'ap', 'cp', 'pg', 'rc', 'pj'];
  let DADOS = null;
  function garantirDados(forcar) {
    if (!forcar && DADOS && DADOS.hoje === hojeISO() && Date.now() - DADOS.em < 15 * MIN) return DADOS;
    montarEstrutura();
    const agora = Date.now(), hoje = hojeISO();
    const D = { hoje, em: agora, dias: [], d0: [], A: {}, P: {}, leads: [], porId: new Map() };
    for (let i = DIAS - 1; i >= 0; i--) { const iso = somaDias(hoje, -i); D.dias.push(iso); D.d0.push(inicioDia(iso)); }
    for (const ad of ADS) { const X = {}; for (const k of MET) X[k] = new Float64Array(DIAS); D.A[ad.id] = X; }
    D.toq = CAMPS.filter((c) => !c.e.rmk).map((c) => ({ c, peso: c.obj === 'alcance' ? 3 : c.obj === 'video' ? 2.5 : c.e.marca ? 0.4 : 1 }));
    DADOS = D;
    for (const c of CAMPS) gerarCampanha(c, D, agora);
    D.leads.sort((a, b) => b.t - a.t);
    for (const L of D.leads) { D.porId.set(L.id, L); aplicarEtapa(L, agora); }
    reagregar();
    return D;
  }
  function gerarCampanha(c, D, agora) {
    const o = OBJ[c.obj], e = c.e;
    const cortes = cortesDe(c);
    const refOrc = 4 * c.orcMax, KF = c.conj.some((cj) => cj.kws.length) ? 1.35 : 1;
    for (let d = 0; d < DIAS; d++) {
      const a = D.d0[d], b = a + DIA;
      if (b <= c.iniMs || a >= agora || (c.fimMs && a >= c.fimMs)) continue;
      const iso = D.dias[d];
      const rc = rng(semente(c.id + '|' + iso));
      const pace = c.p === 'meta' ? 0.97 * ruido(rc, 0.06) : ruido(rc, 0.14);
      const pts = [a];
      for (const x of cortes) if (x > a && x < b) pts.push(x);
      pts.push(b);
      const tr = [];
      for (let i = 0; i + 1 < pts.length; i++) {
        const s = pts[i], f = pts[i + 1];
        const on = ativoEm(c, s), orc = orcEm(c, s);
        const liga = [], kf = [];
        let W = 0;
        for (const ad of c.ads) {
          let vale = on && ativoEm(ad.conj, s) && ativoEm(ad, s);
          let k = 1;
          if (vale && ad.conj.kws.length) { k = fatorPalavras(ad.conj, s); vale = k > 0; }
          liga.push(vale); kf.push(k);
          if (vale) W += ad.ws;
        }
        const taxa = W > 0 ? Math.min(orc, c.dem * c.orc0) : 0;
        tr.push({ s, f, liga, kf, W, taxa, fr: s >= agora ? 0 : fracEntre(s, Math.min(f, agora), a) });
      }
      const mes = MES_CPM[Number(iso.slice(5, 7)) - 1];
      const fdia = DOW[dsem(iso)] * (0.92 + (0.12 * d) / DIAS);
      c.ads.forEach((ad, k) => {
        let g = 0;
        for (const x of tr) if (x.liga[k] && x.fr > 0) g += x.taxa * pace * x.fr * (ad.ws / x.W);
        const ra = rng(semente(ad.id + '|' + iso));
        const nA = ruido(ra, 0.12), nB = ruido(ra, 0.1), nC = ruido(ra, 0.05), nD = ruido(ra, 0.14);
        const idadeAd = (a - ad.iniMs) / DIA;
        const fat = 1 / (1 + (ad.fad * Math.max(0, idadeAd - 14)) / 60);
        const apr = c.p === 'meta' && (a - ad.conj.iniMs) / DIA < 7 ? 0.82 : 1;
        const X = D.A[ad.id];
        let porReal;
        if (o.cpc) {
          const cpc = (e.cpcB || o.cpc) * ad.conj.cpcF * (0.6 + 0.4 * mes) * nA;
          const ctr = (e.ctrB || o.ctr) * ad.conj.ctrF * Math.sqrt(ad.q) * fat * nB;
          const cl = g / cpc;
          X.g[d] = g; X.cl[d] = cl; X.lk[d] = cl; X.im[d] = cl / (ctr / 100);
          porReal = (e.cvrB || o.cvr) / cpc;
        } else {
          const cpm = o.cpm * ad.conj.cpmF * mes * nA * (1 + 0.3 * (1 - fat)) * (apr < 1 ? 1.08 : 1);
          const ctr = o.ctr * Math.sqrt(ad.q) * fat * nB;
          const im = (g / cpm) * 1000, cl = (im * ctr) / 100, lk = cl * o.lk * nC;
          X.g[d] = g; X.im[d] = im; X.cl[d] = cl; X.lk[d] = lk;
          porReal = (1000 / cpm) * (ctr / 100) * o.lk * nC * o.cvr;
        }
        porReal *= c.q * Math.sqrt(ad.q) * ad.conj.cvrF * fdia * nD * apr;
        const rl = rng(semente('L' + ad.id + '|' + iso));
        const N = poisson(rl, refOrc * pace * porReal * KF);
        for (let j = 0; j < N; j++) {
          const t = tempoDe(a, rl()), v = rl();
          if (t >= agora) continue;
          let x = null;
          for (const y of tr) if (t >= y.s && t < y.f) { x = y; break; }
          if (!x || !x.liga[k] || !x.taxa) continue;
          if (v >= (x.taxa * (ad.ws / x.W) * x.kf[k]) / (refOrc * KF)) continue;
          D.leads.push(novoLead(c, ad, iso, d, j, t, D));
        }
      });
    }
  }
  function novoLead(c, ad, iso, d, j, t, D) {
    const id = ad.id + '-' + iso.slice(2).replace(/-/g, '') + '-' + j;
    const r = rng(semente(id));
    const u = [];
    for (let i = 0; i < 36; i++) u.push(r());
    const cj = ad.conj, o = OBJ[c.obj], e = c.e;
    const gen = u[0] < (cj.fem * 1.1) / (cj.fem * 1.1 + (1 - cj.fem)) ? 'F' : 'M';
    const faixa = sortearU(u[1], cj.fxL);
    const lo = Math.max(FAIXAS[faixa][1], cj.idades[0]), hi = Math.max(lo, Math.min(FAIXAS[faixa][2], cj.idades[1]));
    const idade = Math.round(lo + u[2] * (hi - lo));
    const nome = pegarU(u[3], gen === 'F' ? NF : NM) + ' ' + pegarU(u[4], SOB) + (u[5] < 0.45 ? ' ' + pegarU(u[6], SOB) : '');
    const h = semente(id + 'tel');
    const tel = '(91) 9' + (8 + (h % 2)) + '•••-' + String(1000 + (h % 9000)).slice(-4);
    const bairro = sortearU(u[8], BAIRROS.map((x) => x[1] * x[2]));
    const DS = DISP[c.p];
    const disp = DS[sortearU(u[9], DS.map((x) => x[1] * x[2]))][0];
    const PS = POSIC[c.p === 'meta' ? 'meta' : c.obj] || POSIC.pesquisa;
    const posic = PS[sortearU(u[10], PS.map((x) => x[1] * x[2]))][0];
    const OR = ORIGEM[c.obj];
    const origem = OR[sortearU(u[11], OR.map((x) => x[1]))][0];
    const ia = origem === 'WhatsApp' && u[12] < 0.7;
    const lnorm = (med, sd) => Math.exp(Math.log(med) + sd * normalU(u[13], u[14]));
    const prim = Math.max(1, Math.round(abertoEm(t) ? lnorm(7, 0.95) : (proxAbertura(t) - t) / MIN + lnorm(9, 0.8)));
    const ri = sortearU(u[15], EQUIPE.map((x) => x.peso));
    const resp = EQUIPE[ri];
    const ql = u[16] < (e.qlB || o.ql);
    const veloc = prim <= 15 ? 1.12 : prim <= 60 ? 1 : prim <= 240 ? 0.85 : 0.7;
    const pAg = Math.min(0.92, (e.agB || o.ag) * Math.sqrt(c.q) * Math.pow(ad.q, 0.25) * resp.f * (ia ? Math.max(0.95, veloc) : veloc) * Math.sqrt(BAIRROS[bairro][2]));
    const vaiAg = ql && u[17] < pAg;
    const dec = t + prim * MIN + (-Math.log(1 - u[18]) * 16 + 0.4) * HR;
    const ag0 = vaiAg ? horarioConsulta(dec + (1 + Math.floor(u[19] * 9)) * DIA, u[20]) : null;
    const conf = u[21] < 0.72;
    const show = u[22] < (conf ? 0.9 : 0.62);
    const paga = u[23] < 0.97;
    const valor = Math.round((c.ticket * c.extra * (u[24] < 0.22 ? 1.6 + u[25] * 1.4 : 1)) / 10) * 10;
    const mp = MOT_P[c.p];
    const motivoP = ql ? MOTIVOS[sortearU(u[26], mp)] : u[26] < 0.6 ? 'Fora do perfil' : 'Só pesquisando';
    const toques = [];
    const pT = e.rmk ? 0.65 : e.marca ? 0.35 : 0.14;
    if (u[27] < pT) {
      const cands = D.toq.filter((x) => x.c !== c && x.c.iniMs < t - DIA && !(x.c.fimMs && x.c.fimMs < t - 25 * DIA));
      if (cands.length) {
        const i1 = sortearU(u[28], cands.map((x) => x.peso));
        toques.push(cands[i1].c.id);
        if (u[29] < 0.3 && cands.length > 1) { const resto = cands.filter((_, i) => i !== i1); toques.push(resto[sortearU(u[30], resto.map((x) => x.peso))].c.id); }
      }
    }
    toques.push(c.id);
    let obs = '';
    if (e.pais) obs = 'Consulta para ' + (u[31] < 0.5 ? 'o filho' : 'a filha') + ', ' + (2 + Math.floor(u[32] * 13)) + ' anos';
    else if (cj.e.obs === 'marido' && u[31] < 0.7) obs = 'Agendamento para o marido';
    let kw = null, termo = null;
    if (cj.kws.length) {
      const pesos = [], lista = [];
      for (const k of cj.kws) {
        if (!chaveEm(k, t)) continue;
        const vivos = k.termos.filter((tm) => !bloqueado(tm, t));
        const tp = soma(vivos, (tm) => tm.peso);
        for (const tm of vivos) { lista.push(tm); pesos.push(k.vol * k.ctrF * k.cvF * (tm.peso / tp) * tm.conv); }
      }
      if (lista.length && soma(pesos) > 0) { termo = lista[sortearU(u[33], pesos)]; kw = termo.kw; }
    }
    const score = Math.round(limitar(30 + 26 * (c.q * Math.sqrt(ad.q) - 0.8) + (ql ? 24 : -10) + (origem === 'Ligação' ? 9 : origem === 'Formulário' ? -5 : 0) + (BAIRROS[bairro][2] - 1) * 30 + 9 * normalU(u[34], u[35]), 3, 98));
    return { id, cod: '#' + (10000 + (semente(id) % 90000)), c, ad, cj, p: c.p, d, t, nome, gen, idade, faixa, tel, bairro, disp, posic, origem, ia, prim, resp: resp.nome, resp0: resp.nome,
      ql, pAg, vaiAg, dec, ag0, ag: ag0, conf, show, paga, valor, motivoP, toques, obs, kw, termo, score, etapa: 'novo', motivo: '', emEtapa: t };
  }

  /* ------------------------------------------------------------------ etapas do lead (naturais + mudanças feitas no CRM) */
  const ETAPAS = [['novo', 'Novo lead', '#64748b'], ['conversa', 'Em conversa', '#0ea5e9'], ['qualif', 'Qualificado', '#8b5cf6'], ['agendado', 'Agendado', '#f59e0b'], ['compareceu', 'Compareceu', '#14b8a6'], ['pagou', 'Pagou', '#16a34a'], ['perdido', 'Perdido', '#e11d48']];
  const NOME_ETAPA = Object.fromEntries(ETAPAS.map((x) => [x[0], x[1]]));
  function etapaNatural(L, agora) {
    if (L.dec > agora) return L.t + L.prim * MIN > agora ? 'novo' : L.ql && L.t + (L.prim + 40) * MIN < agora ? 'qualif' : 'conversa';
    if (!L.vaiAg) return 'perdido';
    if (L.ag0 > agora) return 'agendado';
    if (!L.show) return 'perdido';
    return L.paga ? 'pagou' : 'compareceu';
  }
  function aplicarEtapa(L, agora) {
    const e = etapaNatural(L, agora);
    L.etapa = e; L.ag = L.ag0; L.resp = L.resp0;
    L.motivo = e === 'perdido' ? (L.vaiAg ? 'Faltou' : L.motivoP) : '';
    L.emEtapa = e === 'novo' ? L.t : e === 'conversa' ? L.t + L.prim * MIN : e === 'qualif' ? L.t + (L.prim + 40) * MIN : e === 'agendado' ? L.dec : e === 'perdido' ? (L.vaiAg ? L.ag0 + HR : L.dec) : L.ag0 + 30 * MIN;
    const ov = O.leads[L.id];
    L.ov = ov || null;
    if (!ov) return;
    if (ov.etapa) { L.etapa = ov.etapa; L.motivo = ov.etapa === 'perdido' ? ov.motivo || 'Outro' : ''; L.emEtapa = ov.em; if (ov.ag) L.ag = ov.ag; }
    if (ov.resp) L.resp = ov.resp;
  }
  function reagregar() {
    const D = DADOS, agora = Date.now();
    for (const id in D.A) for (const k of MET_LEAD) D.A[id][k].fill(0);
    for (const L of D.leads) {
      const X = D.A[L.ad.id];
      if (!X) continue;
      const i = L.d, e = L.etapa;
      X.cv[i]++;
      if (L.ql) X.ql[i]++;
      if (e === 'agendado' || e === 'compareceu' || e === 'pagou' || (e === 'perdido' && L.motivo === 'Faltou')) { X.ag[i]++; if (L.ag && L.ag <= agora) X.ap[i]++; }
      if (e === 'compareceu' || e === 'pagou') X.cp[i]++;
      if (e === 'pagou') { X.pg[i]++; X.rc[i] += L.valor; }
      X.pj[i] += L.valor * (e === 'pagou' ? 1 : e === 'compareceu' ? 0.97 : e === 'agendado' ? (L.conf ? 0.87 : 0.6) * 0.97 : e === 'perdido' ? 0 : L.ql ? L.pAg * 0.78 : 0.03);
    }
    D.P = {};
    for (const id in D.A) {
      const X = D.A[id], P = {};
      for (const k of MET) { const s = new Float64Array(DIAS + 1); for (let i = 0; i < DIAS; i++) s[i + 1] = s[i] + X[k][i]; P[k] = s; }
      D.P[id] = P;
    }
  }

  /* ------------------------------------------------------------------ somas e métricas derivadas */
  function adsDe(lista) { const out = []; for (const x of lista) { if (!x) continue; if (x.tipo === 'anuncio') out.push(x); else if (x.ads) out.push(...x.ads); } return out; }
  function indices(de, ate) { const D = garantirDados(); return [Math.max(0, difDias(D.dias[0], de)), Math.min(DIAS - 1, difDias(D.dias[0], ate))]; }
  function derivar(t) {
    t.ctr = por100(t.cl, t.im); t.cpc = div(t.g, t.cl); t.cpm = t.im ? (t.g / t.im) * 1000 : null; t.freq = t.al ? t.imAl / t.al : null;
    t.cpl = div(t.g, t.cv); t.cpq = div(t.g, t.ql); t.qlp = por100(t.ql, t.cv); t.tx = por100(t.ag, t.cv); t.cpa = div(t.g, t.ag); t.comp = por100(t.cp, t.ap);
    t.cpp = div(t.g, t.pg); t.roas = div(t.rc, t.g); t.roasp = div(t.pj, t.g); t.ticket = div(t.rc, t.pg); t.lucro = t.rc - t.g; t.lucrop = t.pj - t.g;
    return t;
  }
  function somar(ads, de, ate) {
    const D = garantirDados();
    const t = { g: 0, im: 0, cl: 0, lk: 0, cv: 0, ql: 0, ag: 0, ap: 0, cp: 0, pg: 0, rc: 0, pj: 0, al: null, imAl: 0 };
    const [i0, i1] = indices(de, ate);
    if (i1 < i0) return derivar(t);
    const porConj = new Map();
    for (const ad of ads) {
      const P = D.P[ad.id];
      if (!P) continue;
      for (const k of MET) t[k] += P[k][i1 + 1] - P[k][i0];
      if (ad.conj.A) porConj.set(ad.conj, (porConj.get(ad.conj) || 0) + P.im[i1 + 1] - P.im[i0]);
    }
    if (porConj.size) { t.al = 0; porConj.forEach((im, cj) => { t.al += cj.A * (1 - Math.exp(-im / cj.A)); t.imAl += im; }); }
    return derivar(t);
  }
  function serie(ads, de, ate) {
    const D = garantirDados();
    const [i0, i1] = indices(de, ate);
    const out = [];
    for (let i = i0; i <= i1; i++) {
      const t = { dia: D.dias[i], g: 0, im: 0, cl: 0, lk: 0, cv: 0, ql: 0, ag: 0, ap: 0, cp: 0, pg: 0, rc: 0, pj: 0, al: null, imAl: 0 };
      for (const ad of ads) { const X = D.A[ad.id]; if (X) for (const k of MET) t[k] += X[k][i]; }
      out.push(derivar(t));
    }
    return out;
  }
  const campsVis = () => CAMPS.filter((c) => G.plat === 'todas' || c.p === G.plat);
  const leadsEntre = (de, ate, filtro) => { const a = inicioDia(de), b = inicioDia(ate) + DIA; return garantirDados().leads.filter((L) => L.t >= a && L.t < b && (G.plat === 'todas' || L.p === G.plat) && (!filtro || filtro(L))); };

  /* ------------------------------------------------------------------ veiculação (como o Meta e o Google mostram) */
  function perdaOrc(c) { if (c.obj !== 'pesquisa' || !(c.dem < Infinity)) return null; return Math.max(0, 1 - orcDe(c) / (c.dem * c.orc0)); }
  function parcelaImpr(c) { const po = perdaOrc(c); return po == null ? null : Math.max(0.05, 1 - po - (c.e.isR || 0)); }
  function aprendizado(cj) {
    const c = cj.camp, t = Date.now();
    if (c.p !== 'meta' || c.obj === 'alcance') return null;
    const mud = (O.orc[c.id] || []).slice(-1)[0];
    const sig = mud && t - mud.em < 3 * DIA && mud.de && Math.abs(mud.v - mud.de) / mud.de > 0.2;
    const h = hojeISO();
    const n7 = somar(cj.ads, somaDias(h, -6), h).cv;
    if ((t - cj.iniMs) / DIA < 7 || sig) return n7 >= 50 ? null : { t: 'Em aprendizado', tom: 'info', sub: n0(n7) + ' de 50 resultados' + (sig ? ' · reiniciado pela edição de orçamento' : '') };
    if (n7 < 12) return { t: 'Aprendizado limitado', tom: 'warn', sub: n0(n7) + ' resultados em 7 dias' };
    return null;
  }
  function veiculacao(x) {
    const t = Date.now(), meta = x.p === 'meta';
    const c = x.tipo === 'campanha' ? x : x.camp;
    const cj = x.tipo === 'anuncio' ? x.conj : x.tipo === 'conjunto' ? x : null;
    if (x.tipo === 'anuncio' && (O.edits[x.id] || {}).corrigido && t < O.edits[x.id].corrigido + 90000) return { t: 'Em análise', tom: 'info', sub: 'Reenviado para revisão' };
    if (x.tipo === 'anuncio' && reprovadoEm(x, t)) return { t: 'Reprovado', tom: 'err', sub: 'Veja o motivo no anúncio' };
    if (x.tipo === 'anuncio' && t < x.iniMs && x.iniMs - t <= 120000) return { t: 'Em análise', tom: 'info', sub: 'Revisão do ' + NOME_PLAT[x.p] };
    if (!chaveEm(x, t)) return { t: meta ? fem(x, 'Desativada', 'Desativado') : fem(x, 'Pausada', 'Pausado'), tom: 'mut' };
    if (c.fimMs && t >= c.fimMs) return { t: meta ? 'Concluída' : 'Encerrada', tom: 'mut', sub: 'Terminou em ' + dmy(diaDe(c.fimMs)) };
    if (x !== c && !chaveEm(c, t)) return { t: meta ? 'Campanha desativada' : 'Campanha pausada', tom: 'mut' };
    if (cj && x !== cj && !chaveEm(cj, t)) return { t: meta ? 'Conjunto desativado' : 'Grupo pausado', tom: 'mut' };
    if (x.tipo === 'campanha') {
      if (x.ads.length && x.ads.every((ad) => t < ad.iniMs)) return { t: 'Em análise', tom: 'info', sub: 'Revisão do ' + NOME_PLAT[x.p] };
      if (!x.ads.some((ad) => ativoEm(ad, t) && ativoEm(ad.conj, t))) return { t: 'Não veiculando', tom: 'warn', sub: 'Nenhum anúncio ativo' };
    }
    if (cj && x === cj && !cj.ads.some((ad) => ativoEm(ad, t))) return { t: 'Não veiculando', tom: 'warn', sub: 'Nenhum anúncio ativo' };
    if (cj && cj.kws.length && fatorPalavras(cj, t) === 0) return { t: 'Não veiculando', tom: 'warn', sub: 'Nenhuma palavra-chave ativa' };
    if (meta) {
      if (x.tipo === 'campanha') {
        const ap = x.conj.filter((k) => chave(k)).map(aprendizado).filter(Boolean);
        const vivos = x.conj.filter((k) => chave(k)).length;
        if (ap.length && ap.length === vivos && ap[0].t === 'Em aprendizado') return { t: 'Em aprendizado', tom: 'info', sub: ap[0].sub };
        return { t: 'Ativa', tom: 'ok', sub: ap.length ? plural(ap.length, 'conjunto com aprendizado limitado', 'conjuntos com aprendizado limitado').replace('limitado', ap.some((a) => a.t === 'Em aprendizado') ? 'em andamento' : 'limitado') : '' };
      }
      if (cj && x === cj) { const ap = aprendizado(cj); if (ap) return ap; }
      return { t: fem(x, 'Ativa', 'Ativo'), tom: 'ok' };
    }
    if (x.tipo === 'campanha') {
      const po = perdaOrc(x);
      if (po != null && po > 0.1) return { t: 'Limitada pelo orçamento', tom: 'warn', sub: 'Perde ' + pc(po * 100) + ' das impressões' };
      if ((t - x.iniMs) / DIA < 14) return { t: 'Qualificada', tom: 'info', sub: 'Estratégia de lances aprendendo' };
      return { t: 'Qualificada', tom: 'ok' };
    }
    return { t: fem(x, 'Qualificada', 'Qualificado'), tom: 'ok' };
  }
  function historico(x) {
    const H = [];
    if (x.tipo === 'campanha') {
      if (!x.novo) H.push({ em: x.iniMs, campo: 'Criação', para: 'Campanha publicada', por: quem(x.id) });
      x.orcSpec.slice(1).forEach((e, i) => H.push({ em: e.em, campo: 'Orçamento diário', de: rs(x.orcSpec[i].v), para: rs(e.v), por: quem(x.id + i) }));
      if (x.pausaMs && x.pausaMs < Date.now()) H.push({ em: x.pausaMs, campo: 'Status', de: 'Ativa', para: 'Desativada', por: quem(x.id + 'p'), obs: 'Custo por agendamento acima da meta' });
      if (x.fimMs && x.fimMs < Date.now()) H.push({ em: x.fimMs, campo: 'Status', de: 'Qualificada', para: 'Encerrada', por: 'Sistema', obs: 'Data de término atingida' });
    }
    if (x.tipo === 'anuncio') {
      if (x.iniMs > x.camp.iniMs + DIA && !x.camp.novo) H.push({ em: x.iniMs, campo: 'Criação', para: 'Anúncio publicado', por: quem(x.id) });
      if (x.rep) H.push({ em: x.iniMs + 2 * HR, campo: 'Revisão', de: 'Em análise', para: 'Reprovado', por: NOME_PLAT[x.p], obs: x.rep });
    }
    const pre = x.tipo === 'campanha' ? x.id + 'c' : x.tipo === 'conjunto' ? x.id : null;
    for (const h of O.hist) if (h.item === x.id || (pre && h.item.startsWith(pre))) H.push(h);
    return H.sort((a, b) => b.em - a.em);
  }
