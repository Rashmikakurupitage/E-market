// Search that understands Sinhala and Tamil words (typed or spoken) for products that sellers wrote in English.
// "බතික් සාරියක් ඕනේ" finds "Batik saree": filler words are dropped, and each word is matched in
// Sinhala, Tamil or its English meaning. A word may end differently (සාරිය, සාරියක්), so the start is compared.

const WORDS = {
  // Sinhala
  'සාරි': 'saree sari', 'බතික්': 'batik', 'රෙදි': 'textile cloth fabric', 'ලේස්': 'lace', 'බීරලු': 'beeralu lace',
  'මැටි': 'clay', 'බඳුන': 'pot', 'භාජන': 'pot bowl', 'පැදුර': 'mat', 'කොහු': 'coir', 'වේවැල්': 'cane rattan',
  'බෑග': 'bag', 'මල්ල': 'bag', 'කුරුඳු': 'cinnamon', 'ගම්මිරිස්': 'pepper', 'කරාබු': 'clove', 'එනසාල්': 'cardamom',
  'කහ': 'turmeric', 'මිරිස්': 'chilli chili', 'තේ': 'tea', 'කෝපි': 'coffee', 'කිතුල්': 'kithul', 'පැණි': 'treacle honey',
  'මීපැණි': 'honey', 'හකුරු': 'jaggery', 'සහල්': 'rice', 'හාල්': 'rice', 'පොල්': 'coconut', 'තෙල්': 'oil',
  'සබන්': 'soap', 'ලී': 'wood wooden', 'ආභරණ': 'jewel jewellery jewelry', 'මාල': 'necklace', 'ඇඳුම්': 'dress cloth',
  'අත්කම්': 'handicraft', 'ආහාර': 'food', 'කුළුබඩු': 'spice', 'අලංකාර': 'beauty', 'එළවළු': 'vegetable',
  'පලතුරු': 'fruit', 'බීජ': 'seed', 'මල්': 'flower', 'කෘෂි': 'agri', 'කූඩ': 'basket', 'පිඟාන': 'plate',
  // Tamil
  'சேலை': 'saree sari', 'புடவை': 'saree sari', 'பத்திக்': 'batik', 'துணி': 'cloth fabric textile', 'களிமண்': 'clay',
  'பானை': 'pot', 'பாய்': 'mat', 'தேங்காய்': 'coconut', 'கறுவா': 'cinnamon', 'இலவங்கப்பட்டை': 'cinnamon',
  'மிளகு': 'pepper', 'கிராம்பு': 'clove', 'ஏலக்காய்': 'cardamom', 'மஞ்சள்': 'turmeric', 'மிளகாய்': 'chilli chili',
  'தேநீர்': 'tea', 'தேயிலை': 'tea', 'காபி': 'coffee', 'கோப்பி': 'coffee', 'தேன்': 'honey', 'அரிசி': 'rice',
  'எண்ணெய்': 'oil', 'சவர்க்காரம்': 'soap', 'சோப்': 'soap', 'மர': 'wood wooden', 'நகை': 'jewel jewellery jewelry',
  'பை': 'bag', 'கைவினை': 'handicraft', 'உணவு': 'food', 'மசாலா': 'spice', 'காய்கறி': 'vegetable', 'பழ': 'fruit',
  'கூடை': 'basket', 'பூ': 'flower',
  // Districts
  'කොළඹ': 'colombo', 'ගම්පහ': 'gampaha', 'කළුතර': 'kalutara', 'මහනුවර': 'kandy', 'නුවර': 'kandy', 'මාතලේ': 'matale',
  'නුවරඑළිය': 'nuwara eliya', 'ගාල්ල': 'galle', 'මාතර': 'matara', 'හම්බන්තොට': 'hambantota', 'යාපනය': 'jaffna',
  'කිලිනොච්චි': 'kilinochchi', 'මන්නාරම': 'mannar', 'වව්නියා': 'vavuniya', 'මුලතිව්': 'mullaitivu', 'මඩකලපුව': 'batticaloa',
  'අම්පාර': 'ampara', 'ත්‍රිකුණාමල': 'trincomalee', 'කුරුණෑගල': 'kurunegala', 'පුත්තලම': 'puttalam',
  'අනුරාධපුර': 'anuradhapura', 'පොළොන්නරුව': 'polonnaruwa', 'බදුල්ල': 'badulla', 'මොණරාගල': 'monaragala',
  'රත්නපුර': 'ratnapura', 'කෑගල්ල': 'kegalle',
  'கொழும்பு': 'colombo', 'கம்பஹா': 'gampaha', 'களுத்துறை': 'kalutara', 'கண்டி': 'kandy', 'மாத்தளை': 'matale',
  'நுவரெலியா': 'nuwara eliya', 'காலி': 'galle', 'மாத்தறை': 'matara', 'அம்பாந்தோட்டை': 'hambantota',
  'யாழ்ப்பாண': 'jaffna', 'கிளிநொச்சி': 'kilinochchi', 'மன்னார்': 'mannar', 'வவுனியா': 'vavuniya',
  'முல்லைத்தீவு': 'mullaitivu', 'மட்டக்களப்பு': 'batticaloa', 'அம்பாறை': 'ampara', 'திருகோணமலை': 'trincomalee',
  'குருநாகல்': 'kurunegala', 'புத்தளம்': 'puttalam', 'அநுராதபுர': 'anuradhapura', 'பொலன்னறுவை': 'polonnaruwa',
  'பதுளை': 'badulla', 'மொனராகலை': 'monaragala', 'இரத்தினபுரி': 'ratnapura', 'கேகாலை': 'kegalle',
};
const KEYS = Object.keys(WORDS).sort((a, b) => b.length - a.length);

// Words people say around what they want ("I want ...", "show me ...")
const FILLER = new Set([
  'මට', 'මම', 'ඕනෙ', 'ඕනේ', 'අවශ්‍යයි', 'අවශ්‍ය', 'පෙන්වන්න', 'සොයන්න', 'හොයන්න', 'ගන්න', 'කරුණාකර', 'එකක්', 'ටිකක්', 'ඒ', 'මේ', 'සහ', 'දෙන්න', 'තියෙනවද',
  'எனக்கு', 'வேண்டும்', 'காட்டு', 'காட்டுங்கள்', 'தேடு', 'ஒரு', 'கொஞ்சம்', 'தயவுசெய்து',
  'i', 'me', 'want', 'need', 'show', 'find', 'search', 'for', 'a', 'an', 'the', 'some', 'please', 'buy', 'to', 'of', 'and',
]);

const normalize = (text) => String(text || '').toLocaleLowerCase().replace(/[.,!?;:'"()​]/g, ' ');

// Each meaningful word with the other ways it may be written
export function searchTerms(query) {
  return normalize(query)
    .split(/\s+/)
    .filter((word) => word && !FILLER.has(word))
    .map((word) => {
      const key = KEYS.find((k) => word.startsWith(k));
      return key ? [word, key, ...WORDS[key].split(' ')] : [word];
    });
}

// True when every word of the search is found somewhere in the product's text
export function matchesSearch(fields, query) {
  const terms = searchTerms(query);
  if (!terms.length) return true;
  const haystack = normalize(fields.filter(Boolean).join(' '));
  return terms.every((options) => options.some((option) => haystack.includes(option)));
}
