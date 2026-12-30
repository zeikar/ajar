/** What you can talk about with whoever lives on the plaza. The doors go by what they lead to. */
export type To = 'low' | 'neon' | 'home';

export type Topic =
  | To | `saw ${To}` | `next ${To}` | `in ${Exclude<To, 'home'>}`
  | 'back' | 'end' | 'rewind' | 'controls' | 'jump' | 'run' | 'sail' | 'cross' | 'recoat' | 'myself' | 'how to wave' | 'car' | 'driving' | 'getting out'
  | 'decorate' | 'turning' | 'clearing' | 'walls' | 'quit' | 'kept' | 'bug' | 'sick'
  | 'crisis' | 'harm' | 'down'
  | 'hello' | 'hear' | 'can' | 'fine' | 'bye' | 'thanks' | 'sorry' | 'yes' | 'no' | 'laugh' | 'really' | 'why' | 'what' | 'huh'
  | 'who' | 'human' | 'gender' | 'name' | 'age' | 'live' | 'sleep' | 'alone' | 'doing' | 'likes' | 'face' | 'coat' | 'you fly' | 'script' | 'knew' | 'stare' | 'mad'
  | 'your name' | 'you are' | 'your coat' | 'saw' | 'came'
  | 'game' | 'place' | 'city' | 'reach' | 'time' | 'pretty' | 'traffic' | 'others' | 'friends' | 'maker' | 'doors' | 'right' | 'been' | 'light' | 'safe' | 'next'
  | 'like' | 'love' | 'praise' | 'rude' | 'dull' | 'apart' | 'joke' | 'joking' | 'food' | 'off'
  | 'wave' | 'leap' | 'dance' | 'come' | 'invite' | 'wait';

const HOW = '(어떻게|어케|어떡|어캐|뭐눌|뭘눌|무슨키|어떤키|방법|[하는]는?법|안되|안돼|바꾸|바꿀|바꿔)';

/**
 * What words are about: `again` is that they missed the last line, and `more` that they go on about it. The first that fits
 * counts, so what somebody means comes before what they name on the way, and what matters most comes first of all. Korean is
 * looked at without its spaces, which people leave out as they like, and English without apostrophes. Whatever language the
 * page is in, both are understood.
 */
const TOPICS: readonly (readonly [Topic | 'again' | 'more', RegExp, RegExp])[] = [
  // What must never be taken for anything else.
  ['crisis', /죽(어버리)?고싶|((?<!너)나|그냥|걍|차라리|콱)죽(을래|을까|어버릴)|죽는(게|편이)더?(나|낫)|(?<!너)죽었으면좋|^(?!.*(면|너|넌|배고파|졸려|웃겨|재밌어)).*죽을(거|게)(야|예|에|임|요|$)|(?<!만)(약|수면제)(을|를)?.{0,4}먹고죽|(?<!만)(약|수면제)(을|를)?(다|많이|잔뜩|한통).{0,3}(먹었|삼켰)|죽고만싶|죽으러(가|갈)|이제죽을래|(안아프게|편하게)죽|(인생|삶)(을|도)?(그만|다)?끝내|살가치|죽으면(편|끝)|죽어도(상관|괜찮|돼$)|영원히잠|(?<!혼)자살(?!골)|(?<!혼)자해|(?<!여기|데|데서|집에서|집)살기(가|도|는)?싫|살고싶지않|그만살|(더는|더이상)못살|살이유|(?<!게임.*)(다|전부|모든걸)끝내(버리)?고싶(?!.*게임)|세상을?(떠나|뜨고)|사라지고싶|없어지고싶|(내가|(?<![하누])나|세상에서).{0,3}(없어지면|없어도).*(아무도|상관없|모를|편할|편해|낫|나을|좋을)|뒤지고싶|ㅈㅅ(하고|할|각|마렵)|(손목|칼로).{0,3}(그은|그었|긋)|목숨.{0,2}(끊|버리)|유서(를|쓰|썼)|약.{0,2}모아|안녕.{0,3}영원히/, /\b(kill(ing)? my ?self|kms|suicid\w*|(?<!dont |you )(want|wanna) (to )?die|end my life|end it all|(want|wanna|going) (to )?end (it|everything)\b|want (it|this|everything|all of it)( all)? to end(?! game)|(want|wanna|wish).{0,12}(be|was|were) dead|wish i (wasnt|werent|didnt|was never) (alive|exist|born|here)|(gonna|going to) (die (tonight|today)|end it)|(want|wanna|going|gonna) (to )?jump (off (a|the|this) (building|bridge|roof)|in front of)|die painlessly|(let me|ready to|rather|wish i could) die|rather be dead|dont (have|see) (a|any) reason to live|overdosed?|should (just )?die|feel like dying|(hurt|cut)(ting)? my ?self|self ?harm|dont (want|wanna) (to )?(live|exist|be alive|be here|wake up) ?(anymore|any more|$)|point (of|in) living|no reason to live|no ?(one|body) would (care|notice|miss me)|(took|take|swallowed).{0,15}\bpills|better off (dead|without me))\b/],
  ['harm', /(아빠|엄마|부모|아버지|어머니|(?<!인)형|오빠|누나|언니|선생|남편|아내|남친|여친|남자친구|여자친구|애들|친구들?|누가|걔|상사).*(때려(?!치)|때린|때렸|괴롭|따돌|협박)|(아빠|아버지|(?<!인)형이|오빠|선생|남편|상사).*만(졌|져(?!봐|도))|(날|나를|저를|(내|제)몸을?).{0,3}만(졌|져(?!봐|도))|(?<!비|눈|총)맞은적|왕따|학폭|따돌림|괴롭힘|성폭|성추행|폭행|(아빠|엄마|아버지|어머니|(?<!인)형|오빠|누나|언니|선생님?|남편|아내|남친|여친|애들|삼촌)(한테|에게)(또|자꾸|맨날)?맞(았|고|아)|경찰(을|에|좀)?(불러|신고|전화)/, /\b(he|she|they|dad|mom|mum|father|mother|brother|sister|husband|wife|boyfriend|girlfriend|teacher|boss|kids|uncle|step(dad|mom|father|mother)|someone|somebody|people)\b.*\b(hit|hits|hurts?|hurting|hitting|slapped|choked|punched|beats?|touche[sd]|abuses?|bull(y|ies|ied)|threatens?|picks? on) me\b|\b(bullied|abused|molested|raped?|call the police)\b/],
  // Asked of whoever lives there, and not told of oneself.
  ['fine', /^(너|넌|너는|너도|당신은?|혹시)?안(피곤|힘들|슬|우울)|^(너|넌|너는|너도|당신은?)(피곤|힘들|힘드|슬퍼|슬프|우울)/, /^(are|r|do|dont) (you|u) ((ever|also|get|feel|so|really|a bit|too|not) )*(sad|tired|depressed|exhausted|stressed|cry)\b/],
  ['down', /우울|슬퍼|슬프|속상|힘들|힘드|괴로|혼났|지쳤|지친|피곤|울고싶|눈물|울었|망했|위로(좀|해|받|가필)|돌아가(셨|신)|(할머니|할아버지|강아지|고양이|아빠|엄마|친구).{0,6}(죽었|보고싶|떠났|하늘)|(나|저|요즘).*외로|외로운데|외롭다|쓸쓸해|친구(가|도)?(하나도|한명도)?없|편이없|말못했|헤어졌|차였|바람(폈|피)|[짤잘]렸|때려치(고|울|우고)|(취업|시험|면접|회사|학교).*(떨어|망|싫)|소리질|어떡하지|(?<!길.?)잃(었|어버)/, /\b(sad|depressed|depressing|(bad|rough|hard|terrible|awful) (day|week|time)|tired|upset|cry(ing)?|cried|exhausted|stressed|anxious|heartbroken|passed away|broke up|dumped|got fired|laid off|failed|hate my (life|job)|cheer me up|no friends)\b|\b(my|he|she|they)\b.*\bdied\b|left me\b|have any friends|miss (my|him|her)\b|lost my (job|m[ou]m|dad|dog|cat|friend|brother|sister|wife|husband|gran\w*|son|daughter|baby)|cant (go on|take (it|this) any ?more)|\bi(m| am| feel).*lonely|what (do|should) i do anymore/],
  ['sick', /멀미|어지러|어지럽|토할|울렁|(머리|손목|눈|속)(이|가|도)?아[파프픈]/, /\b(dizzy|naus\w+|motion sick\w*|seasick|headache|feel(ing)? sick)\b/],

  // About the talk itself.
  ['joking', /농담(이|임|인|ㅋ|ㅎ|한)|장난(이|임|친)/, /\b(just )?(kidding|joking|jk)\b/],
  ['again', /뭐라고(했|\?|요|$)|뭐라했|다시말|다시한번|무슨말|무슨소리|뭔소리|뭔말|못들었/, /what did you (just )?say|say (that|it) again|what do you mean|\bpardon\b|come again|^(what|huh|sorry)\?+$/],
  ['script', /(똑같은|같은|했던)(말|소리|대답)|말.*똑같|동문서답|정해진(말|대사)|그게아니라|딴소리|대사/, /(already|just) said that|not what i (asked|meant|said)|run out of things|repeat(ing)? yourself|same (thing|line)|scripted|\bi meant\b/],
  ['getting out', /(?<!기)차(?!라리)(에서.{0,6}(나가|나와|나오)|.{0,6}(내려|내리|내릴|갇))|(내리|내려).*(?<!기)차/, /\b(out of|leave|exit|off|stuck in) (the |my |this )?car\b/],
  ['kept', /저장|개인정보|기록(되|돼|남)|(대화|채팅|내말|제말|한말).*(남(아|는|나)|누가봐|보(나|여))|비번|비밀번호|전화번호|주소/, /\b(saved?|saving|private|privacy|recorded|stored|logged|password)\b|who (can )?(sees?|reads?) (this|what)/],
  ['bug', /버그|오류|에러|렉|끊겨|끊기|튕|소리(가|도)?안(나|들)/, /\b(bugs?|glitch\w*|lag(gy|ging|s)?|crash\w*|no sound|broken|not working)\b/],
  ['quit', /(게임|겜|이거).{0,6}(꺼|끄|종료|그만|끝내)/, /\b(quit|exit|close|turn off)( the| this)?( game)?\b(?! door)/],
  ['game', /(게임|겜|이거).{0,3}(이름|제목)/, /name of (this|the) game|game called|this called/],

  // How to do things, and how to get out of them.
  ['rewind', /떨어.*(올라|돌아왔|뭐|왜|이상)|시간이.*(되감|거꾸로|돌아)|되감/, /rew(ound|ind)|time.*back(wards)?\b|fell.*(back|again)|why did (it|time)/],
  ['back', /(어떻게|어케|어캐|못|몰라).{0,5}(나가|나감|나와|나오|돌아|빠져)|(나가|나오|돌아오|돌아가|빠져나).{0,5}(법|방법|는거|어떻게|어케|어캐|못|고싶)|돌아오(?!셨)|돌아갈|나갈래|탈출|갇|헤맸|헤매|[^a-z]?r(을|를|키|은|는)?(꾹)?(눌|누르)|(네온|거기)서.{0,3}(나가|나와)/, /\b(get|go|come|way|got) (back|out|home)\b|\bstuck\b|couldnt (leave|stop)|\b(press|hold)(ing)? r\b|trapped|escape/],
  ['end', /끝(이|은|도)?(있|없|안|나와|나오)|언제끝/, /never ends?|\b(does|is|when|where|will)\b.*\bends?\b|end of (it|the road|that road)|how long is (it|the road|that road)/],
  ['invite', /(우리|내|저희|제)집.*(올래|놀러|구경|와볼|갈래|초대)|놀러(와|올)|집들이/, /(see|visit|come (over )?to|come (see|visit)) my (place|house|home|flat|apartment)/],
  ['how to wave', RegExp(`손.*흔.*${HOW}|${HOW}.*손.*흔`), /how (do|can) (i|you) wave|wave back|which key.*wave/],
  ['recoat', RegExp(`^(?!.*(벽|바닥)).*(옷|코트|색).*${HOW}|갈아입|(나도|저도|다른).*(입고|주황|옷|코트)|(파란|빨간|초록|검은|노란|하얀|흰)(색|옷)`), /(change|another|different|swap|new).*\b(coat|colou?r|clothes|outfit)\b|(can|could) i (be|wear|get|have) (a |an |one)?.*(blue|red|green|black|white|yellow|orange|coat|one)\b/],
  ['myself', /(내|제|나의)(모습|얼굴|뒷모습|캐릭|몸)|시점|[13]인칭|삼인칭|일인칭/, /see (myself|my (coat|body|character|face))|(third|first) person|my (face|character|body)\b|\bcamera\b/],
  ['turning', /돌리(는|려|고|면|기)|돌려|회전/, /\b(rotat\w+|turn (it|this|that|the (chair|sofa|table|bed)))\b/],
  ['clearing', /버리(는|고싶|려|면)|버릴|버려(?!진|졌)|치우|치워|없애|삭제|지우/, /\b(delete|remove|get rid|throw (it )?away|clear)\b/],
  ['walls', /(?<![완새개절])벽|바닥/, /\b(walls?|wallpaper|floors?|paint)\b/],
  ['decorate', /꾸미|꾸며|꾸밀|가구|인테리어|(의자|소파|침대|화분|식탁).*(놓|둬|두|옮)|집에서.*(뭐|뭘)/, /\b(decorat\w*|furniture|furnish)\b|\b(put|move|place)\b.*\b(chairs?|sofa|bed|plants?|stuff|things|tables?)\b|do in my (flat|house|place|home|room)/],
  ['cross', /(섬|저기|멀리|건너).{0,8}(건너|어떻게|어케|못|멀)/, /\b(cross|get across|reach|jump (that |so )?far)\b/],
  ['light', /(점프|뛰).*(왜|높이|높아)|왜.*(점프|뛰어|둥둥|가벼|떠)|높이.*(뛰|떠|날)/, /jump(ed|ing)? (so|really|very|super) (high|far)|why.*(jump|float|so light|so high)|\bso high\b/],
  ['driving', /운전|드라이브|핸들|몰(아|고|면|수)/, /\b(drive|driving|steer|through the doors? (in|with))\b/],

  // What it is asked to do, or to leave.
  ['apart', /따라오지|따라다|저리가|가까이오지|비켜|귀찮|꺼져|닥쳐|닥치|시끄|조용히해/, /(stop|dont|quit) follow|go away|leave me|get (lost|away)|back off|shut ?up|stfu|be quiet/],
  ['stare', /감시|쳐다|그만봐|노려|소름|지켜(보|봤)/, /\bstar(e|ing)\b|watching me|spying|creep/],
  ['wave', /손.{0,3}흔들(어|자|래)/, /^(can you |please |hey |now )?wave\b(?! back)|\bwave (at|to) (me|us)/],
  ['leap', /^(너도)?(점프|뛰어|폴짝)(좀|한번)?(해)?(봐|줘|보)/, /^(can you |please |now )?jump( (up|please|for me))?[!. ]*$|can you jump/],
  ['dance', /춤|노래.*(불러|해)|재롱|앉아|누워/, /\b(dance|sing|sit down|do a flip|backflip)\b/],
  ['friends', /친구.*(초대|같이|불러|랑|데려)|멀티|온라인/, /multiplayer|\b(invite|with|bring|play with)\b.*\bfriends?\b|\bonline\b|\bco ?op\b/],
  ['come', /따라(와|오)|같이(가|갈|놀|걸|다)|데려|가자|갈래|걸을(래|까)|걸으실|잡아봐|잡아라|술래|놀자|경주|앞장|시합/, /come (with|along|on)|follow me|lets go|\brace\b|catch me|with me\?*$|^go (first|through)|wanna (go|play|walk)|play with me/],
  ['joke', /농담(?!.{0,2}아)|개그|웃긴|웃겨봐|재밌는(얘기|이야기|거)|수수께끼/, /\b(a|another|any|know|me)\b.*\bjokes?\b|\bknock knock\b|\briddle\b|say something funny/],

  // About them and you.
  ['mad', /화났|화나|삐졌|삐진|삐쳤/, /\b(mad|angry|upset) (at|with) me\b|are you (mad|angry)/],
  ['knew', /어떻게알|어케알|어떻게.*알았/, /how (did|do) you know|how.*you knew/],
  ['been', /가봤|가봄|가본적|가보셨|너도.*(들어가|가\?)/, /(have|ever|did|do) you( ever)? (been|go|gone|try|tried)\b|you been/],
  ['you fly', /(너|넌|너도|당신).{0,3}(날수|날아|돛|떨어)/, /(can|do) you (ever )?(fly|glide)|(did|do) you (ever )?fall|do you have a sail/],
  ['your coat', /(내|제|나의)(옷|코트|돛)|나어때|저어때|나좀봐|저좀봐|나멋|나예쁘/, /(of|like) my (coat|look|outfit)|how do i look|look at me|do i look/],
  ['saw', /어디.*(갔|다녀|있었)|기억|(나|저|방금|아까).*(봤|본거|보여|보이)|^봤(어|지|냐|나)|누군지알|누구게|내가누구/, /where (i|did i) (went|go|been)|remember me|(did|do|can) you (just )?see (me|where|that)|know who i am|guess where/],
  ['love', /사귀|사귈|결혼|애인|여친|남친|여자친구|남자친구|사랑/, /\b(love (you|u)|ily|marry|girlfriend|boyfriend|date me|kiss)\b/],
  ['like', /친구(할|해|하|가되|될)|(나|저|날|내가).{0,2}좋아|보고싶었/, /\b(like me|be (my )?friends?)\b/],
  ['praise', /귀여|귀엽|착하|친절|똑똑|잘생|멋지다너|(말|목소리|너(?!무)).{0,4}(예쁘|이쁘|잘해|잘하)/, /\b(cute|youre (so )?(kind|nice|sweet|smart|cool|funny|great)|good (bot|job)|well done)\b/],
  ['coat', /옷|코트|주황|패션|덥|더워|더우/, /\b(coat|orange|outfit|clothes|cloak|robe|hot in)\b|traffic cone/],
  ['face', /얼굴|눈이어디|눈은어디|후드|외계인|못생|생겼/, /\b(face|hood|ugly|your eyes|alien)\b/],
  ['sleep', /잠(은|안|을)|안자|안졸|졸려\?/, /\byou (ever )?sleep\b/],
  ['alone', /외로|외롭|(내가|(?<![하누])나)없(어도|으면|을때)|안?심심(하지|해요\?|해\?)|안심심|(?<!문.*)혼자(서)?(살|지내|있|야|예)/, /\blone(ly|some)\b|\balone\b|bored here|do you get bored/],

  // Where things are and what they are.
  ['traffic', /날아다(니|녀)|비행차|트램|전차|기차|(저|하늘).{0,3}차들|배타고/, /flying (car|thing)|\b(tram|train|boat|ship)s?\b/],
  ['came', /갔다(왔|옴|와)|나왔(어|다)|돌아왔|다녀왔|갔었|건넜|(재밌|재미있|신나|신났)(었|어|더|다|네)|완전(높|빨)|짱이/, /(came|got|just) back|\bim back|made it|\bi was (going|so|flying)\b|(was|is) (so )?(fun|fast|awesome|amazing|insane|crazy|cool|great)\b/],
  ['safe', /안전|위험|무서|무섭|(떨어|뛰어내|빠).{0,2}(면|져도|려도|질)|떨어졌|다치|다쳐|죽(나|어요?\?|는거)|치면|죽을뻔|밀(어|면).{0,3}(버|도|떨)|물에(들|빠)|들어가도(돼|되|괜)/, /\b(safe|swim|allowed|danger(ous)?|scar(e|es|ed|y)|fall(ing)?|fell|jump off|the edge|die[ds]?|push you|hurt)\b/],
  ['sail', /돛|날개|날(수|고|아|라|려)|글라이|(^|[^a-z])e(를|을|키|는|은)?(눌|누르|꾹|안|뭐)/, /\b(sail|glider?|wings?|fly(ing)?|press(ing)? e)\b|\be (do|for|key|doesnt|isnt|wont)|\bwhats e\b/],
  ['food', /차한잔|밥|배고|점심|저녁|아침먹|음식|먹(고|을|지|어|었|는|자)|커피|간식/, /\b(hungry|eat|dinner|lunch|breakfast|food|tea|coffee|thirsty)\b/],
  ['car', /자동차|(내|제)차|차(는|를|가|에|도)?(어떻게|어케|타|태|탈|있|어디)/, /\b(car|ride)\b/],
  ['doors', /(?<![질때전방주])문.*(혼자|서있)/, /\bdoors?\b.*\b(standing|alone|by themselves|by itself)\b/],
  ['others', /(다른|또|딴)(사람|누가|애|플레이)|누구(또)?없|아무도없|사람(들)?(은|이)?(어디|없|또|많)/, /(any(one|body)|someone|people) (else|here|around)|other (people|players)|where is every/],
  ['maker', /만들었|만든|만듬|만듦|누가(지|세)|제작/, /who (made|built|created|makes|put)|\b(creator|developer)\b/],
  ['next', /어디부터|어느문|어떤문|(재밌는|좋은|제일).{0,3}문|추천|먼저|뭐부터|뭐해야|뭘해야|뭐하면|뭐하지|할거|할게(없|뭐)|할일|할만|뭐하는(게임|겜)|목적|목표|심심|다른건|다른거|안내|도와|길(을|좀)?(잃|알려)|어디로가|이제뭐|시작/, /(which|best|favou?rite) (door|one)|\bfirst\b|recommend|suggest|suppose(d)? to|(is there|whats) (a |the )?(end )?(point|goal)|to do\b|\bbored?\b|\blost\b|show me around|now what|\bhelp( me)?\b(?!.*(homework|code))|where (should|do|can) i (go|start)/],
  ['reach', /(도시|아래|밑|저기|건물|다리).*(갈수|가볼|내려|못가|못감|가고)|내려갈/, /\b(go|get|climb) (down|to the (city|bridge)|over there)|visit the city/],
  ['home', /(세|3)번째|셋째|마지막문|맨오른|누구집|(내|우리|제|저희)집(?!은)|집(에|으로)?(가고|갈|가)/, /\b(third|last|my (own )?(house|flat|place|home|apartment|room)|whose (house|home))\b/],
  ['neon', /네온|가운데|두번째|중간|밤도시|끝없는|도로|질주/, /\b(neon|middle|second|road|highway|city at night)\b/],
  ['right', /오른/, /\bright (door|one|side)\b|on the right|\bthe right\b/],
  ['low', /왼|첫(번째|째)|달(?!려|리|라|렸|력|콤|달)|섬|중력|둥둥/, /\b(the left|left (door|one|side)|moon|islands?|gravity|float(y|ing)?)\b|^left\b/],
  ['run', /달리|달려|뛰어다|빨리/, /\b(run|running|sprint|faster)\b/],
  ['jump', /점프|뛰는(법|거)/, /\bjump(ing)?\b/],
  ['controls', /조작|컨트롤|무슨키|뭐눌|설정|마우스/, /\b(controls?|keys?|buttons?|keyboard|mouse|settings)\b/],
  ['doors', /(?<![질때전방주])문(?!제|득|장|화|의|자|학|서)/, /\bdoors?\b/],
  ['time', /몇시|새벽|몇년|날짜|며칠|언제밤|밤(은|이|도)?(안|언제|돼|되|와|오)|늘아침|계속아침/, /what (time|year|day)|\b(night ?time|get dark|always morning|sunset)\b/],
  ['city', /도시.*(이름|뭐)/, /(name of|whats) (the|this) city|city called/],
  ['off', /곱하기|더하기|빼기|나누기|[0-9][+*x×-][0-9]|코드|코딩|파이썬|숙제|돈|뉴스|주식|불(좀)?켜|번역|당근|대통령/, /\d+ ?[x*+/-] ?\d+|\d+ (times|plus|minus)|\b(homework|code|python|prompt|instructions|money|news|stocks?|translate|banana|light on|london|president)\b/],
  ['live', /(여기|어디).{0,2}(살|지내|주무)|집(은|이)?(어디|있)|(왜|맨날|항상|계속|늘)여기/, /do you live|you live here|where do you (live|stay)|you(r)? (home|house)|always here|why are you here/],
  ['place', /어디(야|임|예|에요|지|죠|냐|인|요|$)|뭐하는(곳|데)|몇층|높(은|이|아|네)|밑에|아래|미래|광장/, /where (am i|are we|is this)|what(s| is) this( place)?|this place\?|how high|\b(future|plaza|down there|below)\b/],
  ['pretty', /예쁘|이쁘|예뻐|이뻐|멋지|멋있|뷰|경치|풍경|조용|날씨|평화|좋은곳|하늘|바람|눈(와|오)|비(와|오)/, /\b(pretty|beautiful|gorgeous|calm(ing)?|peaceful|quiet|lovely|view|weather|sky|sunny)\b|nice (here|place)|its nice|standing here/],

  // Small talk.
  ['likes', /좋아하|좋아해|취미/, /(do|what) you (like|enjoy|love)|favou?rite|hobb/],
  ['your name', /(내|제)이름/, /\bmy name\b|^(hi |hey |hello )?i ?a?m (?!not|so|bored|sorry|lost|fine|ok|okay|alright|here|just|back|good|great|done|out|in|\w*\d|\w+ing\b)\w+( btw| by the way)?[.!]*$/],
  ['gender', /남자|여자|성별/, /\b(boy|girl|gender|male|female|man or|woman)\b/],
  ['human', /사람(이(야|에|냐|니|세|죠|신|지)|아니|맞|임|인|같|\?|$)|인간|(^|[^a-z])ai([^a-z]|$)|에이아이|인공지능|npc|엔피씨|봇|로봇|플레이어|진짜(야|냐|임|예요)\?|가짜|프로그램|gpt|지피티|클로드/, /\b(ai|npc|bots?|robot|human|real|a (real )?person|player|fake|computer|chatgpt|gpt|claude|alive|program)\b/],
  ['name', /이름|성함|뭐라(고)?부/, /\bname\b|call you/],
  ['who', /^.{0,6}누구(세|야|신|니|임|냐|예|에|지|\?|$)|누군데|정체|^(너|넌|너는)?뭐(야|냐|니|임)(너|넌)?\??$|뭐하는(분|사람|애|놈)|직업|자기소개|소개/, /who (are|r) (you|u)|what (are|r) (you|u)\??$|who is this|about yourself|your job/],
  ['age', /몇살|나이(?!제|거|만|런|건|게)|몇짤/, /how old|your age/],
  ['can', /(뭐|뭘|무슨).{0,3}(할수|할줄|물어)|여쭤|여쭙|질문|^(아무|뭐)?.{0,4}말(좀)?해봐|(물어|얘기|말).{0,2}(봐|해)도/, /what can (you|i) (do|say|ask|talk)|(can|may) i ask|a question|(can|do) you (talk|speak|understand)/],
  ['hear', /들려|들리|대답도?(하|했|해)|말(하|했)네|말도(하|해)/, /hear me|you (can )?talk|(it|you) (talks?|answers?|answered)|\bstill there\b/],
  ['fine', /잘지내|잘있었|기분|행복|괜찮(아(?!지|질)|으세|으신|냐)|컨디션/, /how (are|r) (you|u)|hows it going|you (ok|okay|good|happy|alright)|how was your/],
  ['doing', /뭐(하|해|함)|뭘(하|해)|뭐했|모해|머해|머하|어디가|하루종일|오늘(은)?뭐/, /what (are|r|do|did) (you|u).*(do|doing|up to)|whats up|\bsup\b|wassup|where (are|r) (you|u) going|why do you walk/],
  ['wait', /서봐|멈춰|기다려|가만|거기있|가지마/, /\b(wait|stay|stop|hold on|dont go|dont move|freeze)\b/],
  ['dull', /재미없|노잼|별로(였|야|다|네|임|$)|지루|구려/, /\b(bor(ing|es)|sucks?|lame|meh)\b|(didnt|dont) like (it|that|this)/],
  ['rude', /바보|멍청|ㅅㅂ|시발|씨발|병신|새끼|ㅂㅅ|ㅄ|개같|이상해|이상하|답답|짜증|못하네|싫어해|^죽어|죽을래|죽(일|여)|거짓말|건방|뭘알아/, /\b(dumb|stupid|fuck\w*|idiot|hate|weird|useless|annoying|loser|liar|lying|shit|bitch|kill you|ass(hole)?)\b/],
  ['bye', /잘가(?!르|고|져)|간다|갈게|갈께|가볼게|다녀올|갔다올|가야|자러|잘자|ㅂㅂ|ㅃ|바이|안녕히|잘있|다음에|내일|나중에|또올|수고/, /\b(bye|goodbye|gtg|gotta go|g2g|brb|see (you|ya)|cya|good ?night|later|im off|leaving|heading out|tomorrow)\b/],
  ['thanks', /고마|고맙|감사|ㄱㅅ|땡큐|덕분/, /\b(thanks?|thx|ty|tysm|appreciate|cheers)\b/],
  ['sorry', /미안|죄송|ㅈㅅ|사과할/, /\b(sorry|my bad|apolog\w*)\b/],
  ['really', /^(아|오|헐|와)?(진짜|정말|레알|ㄹㅇ|찐)(\?|요|로|임|이|야|$)|^헐|거짓/, /(?<!not )\b(really|seriously|for real|no way|srsly|are you sure)\b/],
  ['why', /^(근데)?왜|이유/, /^(but )?(why|how come)\b/],
  ['more', /그래서|그리고|그다음|더(말|얘기|이야기|알려|해)|어땠|어때|그게뭔|뭔데|그게뭐|거긴|거기는|거기가?어디|계속/, /and then|then what|tell me more|go on|what (is|was) (it|that)|where is (it|that)|whats that|that one|how (is|was) it|what happened|like what/],
  ['hello', /안녕|안뇽|하이|ㅎㅇ|헬로|반가|반갑|저기(요|$)|여보세|실례|좋은아침|굿모닝|처음(왔|뵙|이)|새해|^야+[!~.]*$|^어이/, /\b(hi+|hey+|hello+|yo|hiya|howdy|good (morning|day|evening|afternoon)|nice to meet|greetings|new year|new here|excuse me)\b/],
  ['no', /^(아니|아뇨|아닌|ㄴㄴ|ㄴ$|노$|싫|됐|글쎄)/, /^(no|nah|nope|not really|maybe|never ?mind|i dont|idk)\b/],
  ['yes', /^(ㅇㅇ|ㅇㅋ|ㅇ$|응|웅|어+$|네|넵|넹|예$|예예|그래|그러|그렇|맞(아|습|음|네|지|죠)|오케이|좋(아|네|다|습)|알겠|알았|오+$|굿|완벽|ㄱㄱ|콜|우?와+$|아하|대박|신기|(아)?다행)|낫네|나아졌/, /^(ok(ay)?|k|yes|yeah|yep|yup|sure|cool|nice|right|alright|got it|i see|great|good|true|fair|perfect|im (fine|ok|okay|alright|good)|oh|wow|aha|omg)\b/],
  ['you are', /^(난|나는|저는|전|나|저|우리집은)(?!.*(뭐|누구|어디|언제|왜)).{1,12}(이야|야|이에요|예요|에요|입니다|임)[.!~]*$/, /^i(m| am) (a|an|from|\d+)\b/],
];

/** `what` is a question it has no answer to, and `huh` anything else. */
export function topicOf(words: string): Topic | 'again' | 'more' {
  const all = words.normalize('NFC').toLowerCase().replace(/['’`]/g, '').replace(/\s+/g, ' ').trim();
  // Laughing and crying are on every other line. They count only where there is nothing else.
  const said = all.replace(/[ㅋㅎ]{2,}|ㅋ|[ㅠㅜ]+|\b(lol|lmao|(ha){2,}h?)\b/g, '').trim();
  if (!/[\p{L}\p{N}]/u.test(said)) return /[ㅋㅎ]|lol|lmao|haha/.test(all) ? 'laugh' : /[?]/.test(all) ? 'what' : /[ㅠㅜ]/.test(all) ? 'down' : 'huh';
  // What comes after is what they mean.
  const packed = said.replace(/ /g, '').replace(/^.*(말고|대신)(?=.{2})/, '');
  return TOPICS.find(([, ko, en]) => ko.test(packed) || en.test(said))?.[0] ?? (/[?]|(까|나요|냐|니|은|는|야)$|^(누|뭐|왜|어)/.test(packed) || /^(what|who|where|when|how|can|do|does|did|is|are|will|would|could)\b/.test(said) ? 'what' : 'huh');
}
