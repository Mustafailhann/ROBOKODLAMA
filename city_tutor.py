"""Local question classification and guided observation. No transcript storage."""
from collections import Counter
import json
import math
import re
from curriculum import LESSONS
from city_stories import STORIES

EXAMPLES = {
    'polarity': 'LED ters olabilir mi kutup yönü artı eksi bacak hangisi nasıl bağlanır kutuplar ledin yönü ışık diyot',
    'resistance': 'direnç niye gerekli koruma akım sınırla parlaklık dirençler direnci neden takıyoruz fazla enerji',
    'switch': 'anahtar kapalı açıkken aç kapa açılmıyor düğme lamba sürekli yanıyor anahtarı açınca değişmiyor',
    'signal': 'sensör sinyal komut motor kart veri sıcaklık araba paket alarm makine algılamıyor komut giriş çıkış',
    'branch': 'seri paralel kol zincir birisi yanıyor ayrı ikisi bağlantı kollar akım yolu seri devre ne demek',
    'short': 'kısa devre tehlike fazla kablo uyarı atlıyor kısa yol kaçak pil kısa devre oldu',
    'tools': 'kamera nasıl döndürürüm arkayı görmüyorum kablo nasıl silerim kaldır hangi düğme tıkla görünüm ekranda',
    'plan': 'nasıl başlarım başlayayım nasıl yapcam nereden başlasam ilk adım nasıl yapacağım bilmiyorum yardım eder misin ne yapmalıyım ipucu verir misin',
    'debug': 'hata yaptım neden olmuyor çalışmıyor yanmıyor denedim yanlış test neden başarısız nerede hata yaptım olmadi',
    'extend': 'başardım başka nasıl yaparım daha iyi fikir icat farklı çözüm geliştirelim tasarım öneri'
}
COACH = {
    'polarity': 'LED’in iki ayağındaki işaretlere bak. Pilin artısından başlayınca LED’in hangi ayağına önce varıyorsun?',
    'resistance': 'Direnç akımı sınırlar. Akımın LED’e ulaşıp dirence hiç uğramadan geri dönebildiği bir yol var mı?',
    'switch': 'Anahtarın arasındaki yolu parmağınla kapat. Akımın hâlâ geçebileceği başka bir yol kalıyor mu?',
    'signal': 'Girdi, karar ve çıktı adımlarını ayır. Önce ne değişiyor, bunu hangi parça algılıyor, sonra hangi parça tepki vermeli?',
    'branch': 'Seri devrede tek yol, paralelde ayrı kollar vardır. Bir LED’i hayalinde çıkarırsan diğerine giden yol kalıyor mu?',
    'short': 'Pilin iki ucu arasında yükten geçmeyen bir yol arayalım. Aynı noktada birleşen kablolar nereye gidiyor?',
    'tools': 'Boş alandan sürükleyerek modeli döndür. Üst ve Arka görünümlerini karşılaştır. Bir kabloyu kaldırmak için Kablo çıkar düğmesine ve ardından kabloya dokun.',
    'plan': 'Değişiklik yapmadan önce tek bir tahmin yaz. Hangi gözlem tahminini destekler?',
    'debug': 'Son denemenden yalnızca bir şeyi değiştir. Önce ve sonra nelerin aynı kaldığına bak.',
}
TOPICS = {'LED yönü':'polarity','Direnç':'resistance','Anahtar':'switch','Seri bağlantı':'branch',
          'Paralel bağlantı':'branch','Kısa devre':'short','Sensör ve kontrol':'signal','Sinyal ve komut':'signal'}
QUESTIONS = {
    0:'Işığın yanması için pilin bir ucundan çıkan yol nerede bitmeli?',
    1:'LED’i çevirirken hangi iki işaret yer değiştiriyor?',
    2:'Bir kabloyu kaldırınca uyarının kaybolacağını nasıl tahmin edebilirsin?',
    15:'Birbirine bağlı parçaların oluşturduğu yol nerede başlıyor?',
    16:'LED’e hiç uğramadan geri dönebildiğin bir yol var mı?',
    17:'Boşta kalan parçanın görevi ne olabilir?',
    3:'İki testte aynı kalan ve değişen şeyleri sayabilir misin?',
    4:'Evin arkasında ön taraftan görünmeyen ne var?',
    5:'Çalışan sinyal ile sönük olanların bağlantılarında ne farklı?',
    18:'Bir parçadan çıkınca arada hangi kabloyu izliyorsun?',
    19:'İki planda aynı parçalar bulunuyor. Yolları da aynı mı?',
    20:'Kırmızının yolunda hiç bulunmayan hangi kablolar var?',
    6:'Kapalı bir halka kurmak için üç parçayı hangi sırayla denersin?',
    7:'Direncin iki ucunu birbirine bağlayan ikinci bir yol olabilir mi?',
    8:'Anahtarın durumu değişse de aynı kalan yol hangisi?',
    21:'Pil yönüne geri dönerken hangi parçalarla karşılaşıyorsun?',
    22:'İki kablo ortak bir uçta birleşirse tek bir yol oluşturur mu?',
    23:'Lambayı söndürmek için halkanın hangi bölümünü kesebilirsin?',
    9:'Birinci LED’den sonra kaç ayrı yol görüyorsun?',
    10:'Bir kolu tek başına izlediğinde kaç direnç görüyorsun?',
    11:'Akımın iki kola ayrıldığı noktayı bulabilir misin?',
    24:'İki kolun son bağlantılarını karşılaştır. Aynı yere ulaşıyorlar mı?',
    25:'Bir LED yönü yüzünden geçişe izin vermiyorsa zincire ne olur?',
    26:'Tek yolu ikiye ayırmadan nasıl kontrol edersin?',
    12:'Bir hata düzeldiği hâlde lamba yanmazsa sırada nereyi kontrol edersin?',
    13:'Sarı kolun diğerlerinde bulunmayan bir yolu var mı?',
    14:'Anahtar kapatıldığında hangi sinyalin davranışı seni şaşırttı?',
    27:'Öndeki yolu izledikten sonra arkadaki yolun nereye vardığına bak.',
    28:'Tek bir kolu nasıl kuracağını düşündün mü? Diğer iki kol için ne değişir?',
    29:'İki durumda da aynı kalan ışığın yolunu diğerleriyle karşılaştır.',
    30:'Araba uzak ve yakınken sensörde ne değişmeli?',
    31:'Sensörün çalışması için ışık ölçümünden önce neye ihtiyacı var?',
    32:'Renk bilgisini kim algılıyor ve ayırıcıya kim komut veriyor?',
    33:'Uyarı rengini değiştiren olayın ne olduğunu tahmin et.',
    34:'İçerisi ısındığında hangi parça karar verir, hangisi hareket eder?',
    35:'Su tekrar azaldığında alarmın nasıl davranmasını beklersin?'
}


def features(text):
    text = text.lower().replace('̇','').translate(str.maketrans('ıöüçğş','ioucgs'))
    words = re.findall('[a-z]+',text)
    return Counter([word[:5] for word in words if len(word)>2] +
                   [word[i:i+3] for word in words for i in range(len(word)-2)])


# Multinomial Naive Bayes trained in memory on Turkish example clusters.
BAGS = {label:features(text) for label,text in EXAMPLES.items()}
VOCAB = set().union(*BAGS.values())


def classify(text):
    words = features(text)
    common = set(words) & VOCAB
    if 'led' in words and not ('diren' in words or 'paral' in words):
        return 'polarity'
    if not common:
        return 'other'
    def score(bag):
        return sum(words[w]*math.log((bag[w]+.5)/(sum(bag.values())+.5*len(VOCAB))) for w in common)
    return max(BAGS, key=lambda label:score(BAGS[label]))


def guide(c,sid,level,question,turn):
    row = c.execute('SELECT state,attempts,hints,stars FROM repair_progress WHERE student=? AND level=?',
                    (sid,level)).fetchone()
    state = json.loads(row['state']) if row else {}
    lesson = LESSONS[level]
    topic = STORIES[level][2]
    intent = classify(question)
    prompt = QUESTIONS[level]
    if intent=='extend':
        return STORIES[level][1]
    if intent=='tools':
        return COACH[intent]
    if intent=='other':
        return 'Bu atölyedeki elektronik sorularında yardımcı olabilirim. '+prompt
    if row and row['stars'] and state.get('lastTest',{}).get('ok') and intent in ('plan','debug'):
        return 'Son testin başarılı. Şimdi farklı bir koşul deneyelim. '+STORIES[level][1]
    context = ''
    if row:
        if state.get('experiment') is not None:
            context=f"{state['experiment']} gözlem adımını tamamladın. Sıradaki değişimden önce bir tahmin yap. "
        elif state.get('lastTest',{}).get('needsOpen'):
            context='Anahtarın iki durumunu da test ettin mi? '
        elif row['attempts']>1:
            context=f"{row['attempts']} deneme yaptın. Son değiştirdiğin bağlantıyı hatırla. "
        elif row['attempts']:
            context='İlk testten bir gözlem seç. '
        elif state.get('w'):
            context=f"Kartında {len(state['w'])} bağlantı var. "
    follow = COACH.get(TOPICS.get(topic),'Pil ile başlayıp her parçanın giriş ve çıkışını sırayla takip et. Yol nerede kesiliyor?')
    if intent in ('plan','debug'):
        return context + ([prompt,follow,COACH[intent]+' '+prompt][min(turn,2)])
    return COACH[intent] + (' '+prompt if TOPICS.get(topic)==intent else '')
