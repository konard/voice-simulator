/**
 * Small, original vocabularies shared by the two speech directions.
 * Words without an explicit reading go through the same productive rules
 * as free input. No recorded audio or external frequency data. Unlicense.
 */
function pack(metadata, digits, words, readings, questions) {
  const dictionary = Object.fromEntries(
    readings
      .trim()
      .split(/\s+/u)
      .map((row) => {
        const [word, ipa] = row.split('=');
        return [word.normalize('NFC'), ipa];
      })
  );
  return {
    metadata,
    digits: digits.split(' '),
    words: [
      ...new Set([
        ...digits.split(' '),
        ...words.trim().split(/\s+/u),
        ...Object.keys(dictionary),
      ]),
    ].filter(Boolean),
    dictionary,
    questions: new Set(questions.split(' ')),
  };
}

export const PACKS = {
  es: pack(
    {
      code: 'es',
      name: 'Spanish',
      native: 'Español',
      sample: '¡Hola mundo! ¿Cómo estás?',
    },
    'cero uno dos tres cuatro cinco seis siete ocho nueve',
    `hola mundo cómo estás buenos días buenas tardes noches gracias muchas por favor muy bien adiós hasta luego mañana hoy ayer amigo amiga amigos familia casa pan agua comida café leche mesa libro cielo azul flores sol luna mar calle ciudad tiempo voz sonido música lengua español hablar escuchar tengo tenemos quiero puedo ir venir saber ver oír leer caminar grande pequeño nueva nuevo bonita todos las los el la un una y de en con para a es son yo tú te él ella somos nosotros me mi tu su se que qué quién cuándo dónde porqué esto aquí ahora sí no también más mucho feliz año día amor nombre perro gato niño niña puerta escuela trabajo tren rápido lento doce diez`,
    'hay=ai soy=soi buenos=ˈbwenos cuatro=ˈkwatɾo nueve=ˈnwebe siete=ˈsjete diez=djes muy=mui hoy=oi seis=seis gracias=ˈɡɾasjas días=ˈdias agua=ˈaɡwa',
    'qué quién cómo cuándo dónde'
  ),
  fr: pack(
    {
      code: 'fr',
      name: 'French',
      native: 'Français',
      sample: 'Bonjour tout le monde ! Merci beaucoup.',
    },
    'zéro un deux trois quatre cinq six sept huit neuf',
    `bonjour monde le la les une des du de je il elle bien merci bonsoir salut au revoir bonne nuit journée ami amie amis amies maison pain café livre école chat chien soleil lune mer rue ville temps voix son musique langue français parler écouter lire voir ici maintenant grand petite petit belle beau travail train famille amour porte toujours aussi non demain hier matin soir comment pourquoi quand où quel quelle`,
    `bonjour=bɔ̃ʒuʁ monde=mɔ̃d tout=tu le=lə les=le des=de de=də je=ʒə tu=ty nous=nu vous=vu ils=il
    est=ɛ es=ɛ suis=sɥi sommes=sɔm sont=sɔ̃ j'ai=ʒe ai=ɛ c'est=sɛ et=e il=il elle=ɛl
    un=œ̃ deux=dø trois=tʁwa quatre=katʁ cinq=sɛ̃k six=sis sept=sɛt huit=ɥit neuf=nœf dix=dis
    bien=bjɛ̃ merci=mɛʁsi beaucoup=boku salut=saly au=o revoir=ʁəvwaʁ aujourd'hui=oʒuʁdɥi
    oui=wi non=nɔ̃ s'il=sil plaît=plɛ pour=puʁ avec=avɛk dans=dɑ̃ sur=syʁ à=a en=ɑ̃ par=paʁ
    pas=pa plus=ply très=tʁɛ ça=sa va=va comment=kɔmɑ̃ qui=ki que=kə quoi=kwa où=u
    veux=vø peux=pø faire=fɛʁ eau=o lait=lɛ pain=pɛ̃ bon=bɔ̃ jour=ʒuʁ voix=vwa temps=tɑ̃
    français=fʁɑ̃sɛ fille=fij famille=famij nuit=nɥi train=tʁɛ̃ chien=ʃjɛ̃ soleil=sɔlɛj
    porte=pɔʁt ville=vil belle=bɛl bonne=bɔn une=yn langue=lɑ̃ɡ livre=livʁ musique=myzik travail=tʁavaj mer=mɛʁ maison=mɛzɔ̃ école=ekɔl parler=paʁle écouter=ekute nom=nɔ̃ mon=mɔ̃ ma=ma ton=tɔ̃`,
    'qui que quoi où quand comment pourquoi quel quelle'
  ),
  pt: pack(
    {
      code: 'pt',
      name: 'Portuguese',
      native: 'Português',
      sample: 'Olá mundo! Bom dia.',
    },
    'zero um dois três quatro cinco seis sete oito nove',
    `olá mundo bom boa dia tarde noite obrigado obrigada muito favor por até logo como você está tudo bem sim não hoje amanhã ontem agora aqui amigo amiga amigos família casa água pão leite café comida livro mesa escola céu azul sol lua mar rua cidade tempo voz som música língua português falar ouvir amar quero posso vamos ir ver ler viver grande pequeno nova novo bela todos os as o a de em no na com para que quem quando onde porque isso eu ela ele nós me meu sua seu uma é são também mais feliz ano amor nome gato cachorro porta trabalho trem rápido devagar dez`,
    `mundo=ˈmũdu bom=bõ dia=ˈd͡ʒia boa=ˈboa tarde=ˈtaɾd͡ʒi noite=ˈnojt͡ʃi hoje=ˈoʒi
    um=ũ dois=dojs três=tɾes cinco=ˈsĩku seis=sejs sete=ˈsɛt͡ʃi oito=ˈojtu nove=ˈnɔvi zero=ˈzɛɾu
    muito=ˈmũjtu bem=bẽj também=tɐ̃ˈbẽj sim=sĩ com=kõ o=u os=us as=as de=d͡ʒi e=i é=ɛ
    eu=ew meu=mew seu=sew em=ẽj tem=tẽj sou=sow foi=foj pão=pɐ̃w coração=koɾaˈsɐ̃w não=nɐ̃w
    manhã=maˈɲɐ̃ água=ˈaɡwa nome=ˈnomi uma=ˈuma obrigado=obɾiˈɡadu`,
    'que quem quando onde como porque'
  ),
  id: pack(
    {
      code: 'id',
      name: 'Indonesian',
      native: 'Bahasa Indonesia',
      sample: 'Halo dunia! Selamat pagi.',
    },
    'nol satu dua tiga empat lima enam tujuh delapan sembilan',
    `halo dunia selamat pagi siang sore malam terima kasih banyak sampai jumpa apa kabar baik sekali saya kamu dia kita kami mereka anda tidak ya ini itu dan di ke dari yang untuk dengan ada mau bisa pergi datang tahu lihat baca makan minum air nasi kopi susu roti buku meja rumah sekolah pintu jalan kota matahari bulan laut langit biru suara bunyi musik bahasa indonesia bicara dengar teman keluarga cinta kucing anjing nama hari waktu besok sekarang baru kecil besar cantik semua siapa kapan mana mengapa bagaimana tolong maaf kerja kereta cepat lambat sepuluh`,
    'sore=soɾe kopi=kopi meja=med͡ʒa besok=besok mereka=məɾeka kereta=kəɾeta baik=baik selamat=səlamat dunia=dunia indonesia=indonesia air=air terima=təɾima kasih=kasih',
    'apa siapa kapan mana mengapa bagaimana'
  ),
  ar: pack(
    {
      code: 'ar',
      name: 'Arabic',
      native: 'العربية',
      sample: 'مرحبا بالعالم! صباح الخير.',
    },
    'صفر واحد اثنان ثلاثة أربعة خمسة ستة سبعة ثمانية تسعة',
    '',
    `صفر=sˤifr واحد=waːħid اثنان=iθnaːn ثلاثة=θalaːθa أربعة=ʔaɾbaʕa خمسة=xamsa ستة=sitta سبعة=sabʕa ثمانية=θamaːnija تسعة=tisʕa عشرة=ʕaʃaɾa
  مرحبا=maɾħaba مرحباً=maɾħaban العالم=alʕaːlam بالعالم=bilʕaːlam عالم=ʕaːlam أهلا=ʔahlan وسهلا=wasahlan
  سلام=salaːm السلام=assalaːm عليكم=ʕalajkum وعليكم=waʕalajkum صباح=sˤabaːħ مساء=masaːʔ الخير=alxajɾ
  شكرا=ʃukɾan شكراً=ʃukɾan جزيلا=d͡ʒaziːlan من=min فضلك=fadˤlik نعم=naʕam لا=laː كيف=kajfa حالك=ħaːluk بخير=bixajɾ
  أنا=ʔanaː أنت=ʔanta هو=huwa هي=hija نحن=naħnu هم=hum هذا=haːða هذه=haːðihi هنا=hunaː هناك=hunaːka
  في=fiː إلى=ʔilaː على=ʕalaː مع=maʕa و=wa ما=maː أين=ʔajna متى=mataː لماذا=limaːðaː هل=hal
  يوم=jawm اليوم=aljawm غدا=ɣadan الآن=alʔaːn جميل=d͡ʒamiːl جيد=d͡ʒajjid كبير=kabiːɾ صغير=sˤaɣiːɾ
  بيت=bajt باب=baːb ماء=maːʔ قهوة=qahwa خبز=xubz كتاب=kitaːb مدرسة=madɾasa مدينة=madiːna شمس=ʃams قمر=qamaɾ سماء=samaːʔ
  صوت=sˤawt الصوت=asˤsˤawt لغة=luɣa العربية=alʕaɾabijja أحب=ʔuħibb أريد=ʔuɾiːd أسمع=ʔasmaʕ اسمي=ismiː صديق=sˤadiːq الله=allaːh`,
    'ما أين متى لماذا كيف'
  ),
  ur: pack(
    {
      code: 'ur',
      name: 'Urdu',
      native: 'اردو',
      sample: 'سلام دنیا! آپ کیسے ہیں؟',
    },
    'صفر ایک دو تین چار پانچ چھ سات آٹھ نو',
    '',
    `صفر=sɪfɾ ایک=eːk دو=d̪oː تین=t̪iːn چار=t͡ʃaːɾ پانچ=pãːt͡ʃ چھ=t͡ʃʰə سات=saːt̪ آٹھ=aːʈʰ نو=nɔː دس=d̪əs
  سلام=səlaːm دنیا=d̪ʊnɪjaː السلام=əssəlaːm علیکم=əlɛːkʊm وعلیکم=ʋəlɛːkʊm صبح=sʊbə خیر=xɛːɾ بخیر=bəxɛːɾ شام=ʃaːm رات=ɾaːt̪
  آپ=aːp کیسے=kɛːseː ہیں=ɦɛ̃ː میں=mɛ̃ː ٹھیک=ʈʰiːk ہوں=ɦũː شکریہ=ʃʊkɾɪjaː بہت=bəɦʊt̪ ہاں=ɦãː نہیں=nəɦĩː
  تم=t̪ʊm وہ=ʋoː یہ=jeː ہم=ɦəm ہے=ɦɛː ہو=ɦoː تھا=t̪ʰaː تھی=t̪ʰiː اور=ɔːɾ کا=kaː کی=kiː کے=keː سے=seː کو=koː پر=pəɾ لیے=lɪeː
  کیا=kjaː کہاں=kəɦãː کب=kəb کون=kɔːn کیوں=kjũː یہاں=jəɦãː آج=aːd͡ʒ کل=kəl اب=əb دن=d̪ɪn وقت=ʋəqt̪
  اچھا=ət͡ʃt͡ʃʰaː اچھی=ət͡ʃt͡ʃʰiː خوبصورت=xuːbsuːɾət̪ بڑا=bəɽaː چھوٹا=t͡ʃʰoːʈaː
  گھر=ɡʱəɾ پانی=paːniː چائے=t͡ʃaːeː روٹی=ɾoːʈiː کتاب=kɪt̪aːb شہر=ʃəɦəɾ سورج=suːɾəd͡ʒ چاند=t͡ʃaːnd̪
  آواز=aːʋaːz زبان=zəbaːn اردو=ʊɾd̪uː دوست=d̪oːst̪ میرا=meːɾaː نام=naːm خدا=xʊd̪aː حافظ=ɦaːfɪz`,
    'کیا کہاں کب کون کیوں کیسے'
  ),
  bn: pack(
    {
      code: 'bn',
      name: 'Bengali',
      native: 'বাংলা',
      sample: 'হ্যালো পৃথিবী! কেমন আছেন?',
    },
    'শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয়',
    'আমি তুমি সে আমরা তোমরা তারা আমার নাম কী কি কোথায় কখন কেন আজ কাল এখন সকাল রাত দিন সময় ভালো বড় ছোট নতুন বন্ধু পরিবার পানি জল চা ভাত বই বাড়ি শহর আকাশ চাঁদ গান কথা বলা ভালোবাসি হ্যাঁ না',
    `শূন্য=ʃunno এক=ɛk দুই=d̪ui তিন=t̪in চার=t͡ʃaɾ পাঁচ=pãt͡ʃ ছয়=t͡ʃʰɔj সাত=ʃat̪ আট=aʈ নয়=nɔj দশ=d̪ɔʃ
  হ্যালো=hɛlo পৃথিবী=pɾit̪ʰibi বিশ্ব=biʃʃo নমস্কার=nɔmoʃkaɾ স্বাগতম=ʃaɡɔt̪ɔm সালাম=salam
  কেমন=kɛmon আছেন=at͡ʃʰen আছি=at͡ʃʰi আছ=at͡ʃʰo আপনি=apni ধন্যবাদ=d̪ʱonnobad̪ অনেক=ɔnek খুব=kʰub
  বাংলা=baŋla বাংলাদেশ=baŋlad̪eʃ ভাষা=bʱaʃa শব্দ=ʃɔbd̪o আমি=ami তুমি=t̪umi ভালো=bʱalo ভাল=bʱalo
  হয়=hɔj এই=ei এবং=eboŋ আমার=amaɾ তোমার=t̪omaɾ আপনার=apnaɾ কে=ke কী=ki কেন=kɛno কোথায়=kot̪ʰaj
  শুভ=ʃubʱo সকাল=ʃɔkal সূর্য=ʃuɾd͡ʒo দিন=d̪in আজ=ad͡ʒ নতুন=nɔt̪un সময়=ʃɔmɔj বড়=bɔɽo ছোট=t͡ʃʰoʈo
  বই=bɔi হ্যাঁ=hɛ̃ সুন্দর=ʃund̪ɔɾ কথা=kɔt̪ʰa শুনতে=ʃunt̪e চাই=t͡ʃai বলি=bɔli`,
    'কে কি কী কেন কোথায় কেমন কখন'
  ),
};

export const PACK_CODES = Object.keys(PACKS);
