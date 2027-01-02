import { BUTTONS, capsOf, type Control } from "./actions"
import type { Hands } from "./device"

// The languages of the game. The English text is its own key, so the code reads as the
// screen does, and TypeScript refuses a text that has no translation. Numbers and names go in at {0}, and what
// a player presses at the name of its action, as in {smash}: no text names a key.
export const VI = {
  // Menus
  "Match": "Thi đấu", "1v1 against computer": "1 đấu 1 với máy", "Play a friend": "Đấu với bạn", "1v1 online, by link": "Online, gửi link là vào",
  "Practice": "Tập luyện", "Shuttle machine and targets": "Máy bắn cầu và điểm ngắm", "Sound": "Âm thanh", "How to play": "Cách chơi", "Controls": "Điều khiển", "Language": "Ngôn ngữ",
  "{0} matches played": "{0} trận đã đánh",
  "{rows} move": "{rows} di chuyển", "or": "hoặc", "{okOr} confirm": "{okOr} chọn", "{sides} switch": "{sides} đổi", "{tiles} switch": "{tiles} đổi", "{back} back": "{back} quay lại", "{rows} row": "{rows} chọn dòng", "{sides} adjust": "{sides} chỉnh",
  "Turn your phone": "Xoay ngang điện thoại", "The court needs the wide side. If nothing turns, switch off the rotation lock.": "Sân cần màn hình ngang. Nếu xoay mà không đổi, hãy tắt khoá xoay màn hình.", "Full screen": "Toàn màn hình",
  // What the thumbs play with. The names in capitals are on the buttons.
  "DROP": "BỎ NHỎ", "CLEAR": "PHÔNG", "SMASH": "ĐẬP", "JUMP": "NHẢY", "the left stick": "cần trái", "a drag": "thao tác kéo", "a drag up": "thao tác kéo lên", "the left stick up": "cần trái đẩy lên", "Pressing nothing": "Đừng bấm gì", "here": "vào đây",
  "Main menu": "Menu chính", "Game modes": "Chế độ chơi", "Player select": "Chọn nhân vật", "Players": "Nhân vật", "Racket select": "Chọn vợt", "Rackets": "Vợt",
  "Match setup": "Thiết lập trận", "Previous opponent": "Đối thủ trước", "Next opponent": "Đối thủ sau", "In-match HUD": "Thông tin trận đấu", "Serving": "Đang giao cầu", "Match result": "Kết quả trận", "Replay": "Xem lại",
  "One step back": "Lùi một bước", "One step on": "Tới một bước", "Place in the replay": "Vị trí trong đoạn xem lại",

  // The first visit
  "First time here?": "Lần đầu chơi?", "Welcome": "Chào mừng",
  "Learn it on court in about two minutes.": "Vào sân học khoảng hai phút là chơi được.",
  "Your friend's room is waiting. Learn to play first, in about two minutes.": "Phòng của bạn bè đang chờ. Học chơi trước đã, khoảng hai phút thôi.",
  "Teach me": "Dạy tôi chơi", "about 2 minutes": "khoảng 2 phút", "I know how to play": "Tôi biết chơi rồi",

  // How to play
  "Run into the ring on the floor. A yellow ring is a forehand, a blue one a backhand. A high shuttle is a backhand only deep in the corner, when you stop short of running round it.": "Chạy vào vòng tròn trên sàn. Vòng vàng là thuận tay, vòng xanh dương là trái tay. Cầu cao chỉ phải ve trái tay ở góc cuối sân, khi bạn không kịp chạy vòng qua quả cầu.",
  "Hold for a drop, or a net shot at the front. Against a smash, run into the ring and tap or hold it to block. Let go on time to keep it tight.": "Giữ để bỏ nhỏ, hoặc gài lưới khi ở gần lưới. Khi bị đập, chạy vào vòng rồi bấm hoặc giữ để đỡ. Thả đúng lúc thì cầu rơi sát lưới.",
  "Hold for a clear. A clean one pins your rival to the back line, where a smash loses its force. Aim it long, with {aimUp}, and it flies fast and low: use it when they stand near the net. Low shuttles become a lift; against a smash, load it and let go on time or it falls short.": "Giữ để phông cầu ra cuối sân. Phông chuẩn thì đối thủ bị dồn về vạch cuối, đập yếu hẳn. Ngắm xa bằng {aimUp} thì cầu bay nhanh và thấp: dùng khi đối thủ đang ở gần lưới. Cầu thấp thì thành hất cầu; khi bị đập, giữ đủ lực rồi thả đúng lúc, không thì cầu rơi ngắn.",
  "Hold for a smash. Below smash height it is a flat drive, and against a smash a counter-drive: fast, but riskier than a block.": "Giữ để đập cầu. Cầu thấp quá thì thành tạt cầu. Khi bị đập thì là phản tạt: nhanh, nhưng dễ hỏng hơn đỡ.",
  "While you hold a shot, or before you serve, steer where it goes. The mark stays inside the lines. Let go too early or too late, a shot comes short and weak; played on the run, it may go out. Orange is risky.": "Đang giữ cú đánh, hoặc trước khi giao cầu, thì dùng để chỉnh chỗ cầu rơi. Dấu ngắm luôn nằm trong sân. Thả sớm hay trễ thì cầu ngắn và yếu; vừa chạy vừa đánh thì dễ ra ngoài. Dấu màu cam là dễ ra ngoài.",
  "Let go": "Thả tay", "When the closing ring meets the circle. That is the whole timing.": "Khi vòng thu nhỏ chạm vào vòng tròn. Canh đúng lúc đó là được.",
  "Jump, for a steeper smash. With {drop} it makes a chop: a fast sliced drop that looks like a smash until the hit.": "Nhảy, để đập cắm hơn. Nhảy rồi đánh {drop} thì thành chặt cầu: bỏ nhỏ nhanh, trông y như đập cho tới lúc chạm cầu.", "Leave a shuttle that is flying out.": "Bỏ quả cầu sắp ra ngoài.",
  "Put a thumb down anywhere on the left to run. Hold a shot with the other, drag it to where the shuttle should go and let go to hit. {jump} waits for its moment: tap it before the shot or while you hold it.": "Đặt ngón cái vào bất kỳ đâu bên trái để chạy. Ngón kia giữ nút đánh, kéo về phía muốn cầu rơi rồi thả để đánh. {jump} tự canh đúng lúc: chạm trước khi đánh hoặc trong lúc giữ nút đánh.",
  "The green bar at your feet is your stamina for the whole match. Every shot and every step takes some, smashes and jumps the most, and it hardly comes back. When it gets low you run slower, hit softer and miss more.": "Thanh xanh dưới chân là thể lực cho cả trận. Cú đánh nào, bước chạy nào cũng tốn một ít, đập và nhảy tốn nhất, và gần như không hồi lại. Khi còn ít thì chạy chậm, đánh nhẹ và dễ hỏng hơn.",
  "Arrow keys work too. {pause} pauses.": "Dùng phím mũi tên cũng được. {pause} để tạm dừng.", "Back": "Quay lại", "Start the lesson": "Vào bài học",

  // Choosing
  "Player": "Nhân vật", "Racket": "Vợt", "Friend": "Bạn bè", "Height": "Chiều cao", "Weight": "Cân nặng", "Hand": "Tay thuận", "Right": "Phải", "Left": "Trái", "Balance": "Điểm cân bằng",
  "Choose player": "Chọn nhân vật", "Choose opponent": "Chọn đối thủ", "Choose racket": "Chọn vợt", "Starts with {0}": "Vợt mặc định: {0}", "{0}'s racket": "Vợt của {0}", "For {0}": "Cho {0}",
  "{0} mm, head-heavy": "{0} mm, nặng đầu", "{0} mm, head-light": "{0} mm, nhẹ đầu", "{0} mm, even": "{0} mm, cân bằng",
  "Smash": "Đập cầu", "Speed": "Tốc độ", "Net": "Trên lưới", "Defence": "Phòng thủ", "Backhand": "Trái tay", "Guile": "Đánh lừa", "Stamina": "Thể lực",
  "Power": "Lực", "Swing speed": "Tốc độ vung", "Control": "Kiểm soát", "Touch": "Cảm giác", "Forgiveness": "Dễ đánh",
  "Malaysia": "Malaysia", "China": "Trung Quốc", "Indonesia": "Indonesia", "Denmark": "Đan Mạch", "Japan": "Nhật Bản", "Chinese Taipei": "Đài Bắc Trung Hoa", "South Korea": "Hàn Quốc", "Spain": "Tây Ban Nha", "Vietnam": "Việt Nam",
  "Fastest feet in the game, and a jump smash to match": "Đôi chân nhanh nhất, thêm cú nhảy đập đáng gờm",
  "No weak side, and steadier when the points get big": "Không có điểm yếu, càng điểm lớn càng vững",
  "The backhand other players dream about": "Cú trái tay ai cũng thèm",
  "Hits down from a height nobody else reaches": "Đập từ độ cao không ai với tới",
  "Shows you one shot and plays another": "Giả một kiểu, đánh một kiểu",
  "Moves you from corner to corner until you crack": "Điều cầu bốn góc cho đến khi bạn đuối",
  "All-out attack, from the backhand side too": "Tấn công tổng lực, kể cả bên trái tay",
  "Absorbs the attack, then takes the net": "Hoá giải đòn tấn công rồi chiếm lưới",
  "You never know where the shuttle is going": "Không ai đoán được cầu sẽ đi đâu",
  "Everything comes back, all day long": "Quả nào cũng trả lại, đánh cả ngày không mệt",
  "Loud, quick, and unstoppable on a run": "Máu lửa, nhanh, vào đà là khó cản",
  "First to every shuttle at the net": "Cầu lên lưới là có mặt trước tiên",
  "A trick for every shot, and breath for half of them": "Quả nào cũng có mẹo, chỉ thiếu hơi để đánh hết",
  "Never in a hurry: he waits, and then he finds the gap": "Không vội: kiên nhẫn chờ, rồi đưa cầu vào chỗ trống",
  "Hardest smash. Punishes a late hand": "Đập mạnh nhất. Vung trễ là trả giá",
  "Fast, heavy smashes. Slow in defence": "Đập nhanh và nặng. Phòng thủ chậm",
  "A smasher's racket that stays easy to use": "Vợt tấn công mà vẫn dễ đánh",
  "Smash all day without tiring": "Đập cả ngày không mỏi",
  "Whips through drives and blocks": "Tạt và đỡ cực nhanh",
  "Puts the shuttle where you point": "Chỉ đâu cầu rơi đó",
  "Light and patient. Good to learn with": "Nhẹ, dễ tính. Hợp với người mới",
  "Old, heavy, and lovely at the net": "Cũ, nặng, nhưng trên lưới rất hay",
  "You": "Bạn", "vs": "vs", "Opponent": "Đối thủ", "Level": "Độ khó", "Rookie": "Tân binh", "Pro": "Pro", "Ace": "Cao thủ", "Points": "Số điểm", "First to 11": "Chạm 11", "First to 21": "Chạm 21", "First to {0}": "Chạm {0}",
  "Start match": "Vào trận", "{0}, first to {1}": "{0}, chạm {1}", "right-handed": "thuận tay phải", "left-handed": "thuận tay trái",

  // On court
  "on target": "trúng đích", "on target, best run {0}": "trúng đích, liên tiếp {0}", "Speed {0}%": "Tốc độ {0}%", "Mixed": "Trộn", "High": "Cầu cao", "Short": "Cầu ngắn", "Flat": "Cầu tạt",
  "Middle": "Giữa", "Body": "Vào người", "Lines": "Sát biên", "{feed4} again: next place": "Bấm {feed4} nữa để đổi chỗ", "{feed5} again: next place": "Bấm {feed5} nữa để đổi chỗ", "Faster after every {0} in a row": "Cứ {0} quả liền là nhanh hơn", "saved": "đỡ được", "in a row": "liên tiếp", "best run": "kỷ lục", "next km/h": "km/h tới",
  "driven back": "tạt trả được", "Hold {smash} early, let go as the rings meet: it goes back flat": "Giữ {smash} sớm, hai vòng chạm nhau thì buông: cầu tạt trả đi căng", "Driven back": "Tạt trả được", "Not driven back": "Không tạt trả được", "Not a drive": "Không phải cú tạt", "Too high": "Cầu bổng quá", "Let go too late": "Buông quá trễ",
  "Saved": "Đỡ được", "Not saved": "Không đỡ được", "faster": "nhanh hơn", "after {0} in a row": "sau {0} quả liên tiếp",
  "Rally": "Đường cầu", "You, {0}": "Bạn, {0}",
  "High serve": "Giao cao", "Short serve": "Giao ngắn", "Clear": "Phông cầu", "Drop": "Bỏ nhỏ", "Chop": "Chặt cầu", "Drive": "Tạt cầu", "Net shot": "Gài lưới", "Lift": "Hất cầu", "Block": "Đỡ cầu", "Net kill": "Chụp lưới", "Counter-drive": "Phản tạt",
  "Into the net": "Vướng lưới", "Service fault": "Lỗi giao cầu", "Out, {0} cm wide": "Ra biên dọc {0} cm", "Out, {0} cm long": "Ra biên ngang {0} cm", "In": "Trong sân",
  "Late by {0} ms": "Trễ {0} ms", "Early by {0} ms": "Sớm {0} ms", "backhand": "trái tay", "Badly placed": "Đứng sai chỗ", "badly placed": "đứng sai chỗ", "Stretched": "Với quá xa",
  "Perfect": "Hoàn hảo", "Perfect backhand": "Trái tay hoàn hảo", "Backhand {0}": "{0} trái tay", "Perfect block": "Đỡ hoàn hảo", "Missed": "Đánh hụt", "On target": "Trúng đích", "Match point": "Điểm quyết định", "Nice feint!": "Lừa đẹp!",
  "Dive": "Bay người", "Between the legs": "Qua háng", "Behind the back": "Sau lưng", "What a dive!": "Bay người cứu cầu!", "Between the legs!": "Đánh qua háng!", "Behind the back!": "Đánh sau lưng!",
  "Just out of reach? Keep running at it with a shot held: you may still save it": "Cầu hơi quá tầm? Cứ giữ cú đánh và chạy tới: vẫn có thể cứu được",
  "Hold {smash} and press {drop} as the rings meet: a smash that turns into a drop": "Giữ {smash}, hai vòng vừa chạm nhau thì bấm {drop}: giả đập thành bỏ nhỏ",
  "Your serve: {drop} short, {clear} high, aim with {aim}": "Bạn giao cầu: {drop} ngắn, {clear} cao, ngắm bằng {aim}", "{leave} leaves a shuttle that is flying out": "{leave} để bỏ quả cầu sắp ra ngoài", "Use {up} as you let go of a smash to follow it to the net": "Vừa thả cú đập vừa dùng {up} để lao theo lên lưới", "{jump} jumps for a steeper smash": "{jump} để nhảy, đập sẽ cắm hơn", "{jump} with {drop} chops: it looks like a jump smash and falls short": "{jump} cùng {drop} là chặt cầu: trông như nhảy đập mà cầu rơi ngắn",
  "{clear} aimed long with {aimUp} clears fast over a rival at the net": "{clear} rồi ngắm xa bằng {aimUp}: phông nhanh qua đầu đối thủ đang ở gần lưới",
  "Against a smash, run into the ring and press {drop} to block": "Bị đập thì chạy vào vòng, bấm {drop} để đỡ", "{smash} sends a smash straight back, if you time it": "{smash} trả thẳng cú đập, nếu canh đúng lúc",
  "run, aim": "chạy, ngắm", "drop, block": "bỏ nhỏ, đỡ", "clear, lift": "phông, hất", "smash, drive": "đập, tạt", "jump": "nhảy", "dance": "nhảy trêu", "leave it": "bỏ cầu", "hide this": "ẩn bảng này",

  // The lesson
  "Run to the ring": "Chạy tới vòng tròn", "The shuttle comes down there. The ring turns green once you are in it.": "Cầu sẽ rơi ở đó. Vào trong vòng thì vòng chuyển sang xanh lá.",
  "Hold a shot": "Giữ một cú đánh", "Stop in the ring and hold {clear}. Yellow is a forehand, blue a backhand.": "Dừng trong vòng và giữ {clear}. Vàng là thuận tay, xanh dương là trái tay.",
  "Let go on time": "Thả đúng lúc", "Keep {clear} down. A white ring closes in: let go when it meets the circle.": "Giữ nguyên {clear}. Một vòng trắng thu nhỏ dần: thả tay khi nó chạm vòng tròn.",
  "Aim": "Ngắm hướng", "While you hold {clear}, steer the mark onto the orange circle. Aim with {aim}: a little for near, more for the lines.": "Đang giữ {clear} thì di chuyển dấu ngắm vào vòng cam bên kia sân. Ngắm bằng {aim}: ít thì gần, nhiều thì ra sát vạch.",
  "Drop it short": "Bỏ nhỏ", "Same timing, with {drop}. The shuttle falls just behind the net.": "Canh y như vậy, nhưng với {drop}. Cầu sẽ rơi ngay sau lưới.",
  "Same timing, with {smash}, while the shuttle is high. {jump} first makes you jump.": "Canh y như vậy, với {smash}, lúc cầu còn cao. Bấm {jump} trước để nhảy đập.",
  "Fool them": "Đánh lừa", "Hold {smash} as for a smash. Just as the white ring meets the circle, press {drop}: it drops instead. Changing later fools better, sooner is safer.": "Giữ {smash} như sắp đập. Đúng lúc vòng trắng chạm vòng tròn thì bấm {drop}: cầu thành bỏ nhỏ. Đổi càng trễ càng dễ lừa, đổi sớm thì chắc hơn.",
  "Block a smash": "Đỡ cú đập", "Now it comes fast. Run into the ring and hold {drop}. The racket blocks by itself, best in the middle.": "Giờ cầu tới rất nhanh. Chạy vào vòng và giữ {drop}. Vợt sẽ tự đỡ, đứng giữa vòng là tốt nhất.",
  "You are ready": "Sẵn sàng rồi", "In a match, {drop} serves short and {clear} serves high, onto the marks. Move them with {aim}. Win a rally, win a point. The green bar at your feet is your stamina for the whole match: it hardly comes back.": "Khi vào trận, {drop} giao cầu ngắn, {clear} giao cầu cao, rơi đúng dấu ngắm. Chỉnh dấu bằng {aim}. Thắng một đường cầu được một điểm. Thanh xanh dưới chân là thể lực cho cả trận, gần như không hồi lại.",
  "Skip this step": "Bỏ qua bước này", "Go on": "Tiếp tục", "Skip the lesson": "Bỏ qua bài học",

  // Pause and result
  "Paused": "Tạm dừng", "The match goes on": "Trận đấu vẫn tiếp tục", "Leave the match": "Rời trận", "Resume": "Chơi tiếp", "Start again": "Chơi lại từ đầu", "Keys on court": "Bảng phím trên sân", "Shown": "Hiện", "Hidden": "Ẩn", "Shuttles": "Loại cầu", "Smashes to": "Hướng đập", "Drives to": "Hướng tạt",
  "Against a friend, first to {0}": "Đấu với bạn, chạm {0}", "You win": "Bạn thắng", "Your friend wins": "Bên kia thắng", "{0} wins": "{0} thắng", "Fastest smash": "Cú đập nhanh nhất", "Longest rally": "Đường cầu dài nhất",
  "None": "Chưa có", "{0} shots": "{0} chạm", "Play again": "Đấu lại", "Highlights": "Pha cầu hay", "1 point": "1 điểm", "{0} points": "{0} điểm", "Change player": "Đổi nhân vật",
  "Watch again": "Xem lại", "Drag or use {turn} to look around, scroll or press {closer} and {away} to zoom": "Kéo chuột hoặc dùng {turn} để xoay, cuộn chuột hoặc bấm {closer} và {away} để thu phóng",
  "Drag to look around, tap to stop": "Kéo để xoay, chạm để dừng",
  "Previous": "Trước", "Next": "Sau", "Pause": "Dừng", "Play": "Chạy", "Skip": "Bỏ qua", "Save picture": "Lưu ảnh", "{0} of {1}": "{0} trên {1}", "{0}, {1} at {2} km/h after {3} shots": "{0}, {1} {2} km/h sau {3} chạm",

  // Against a friend
  "Your name": "Tên của bạn", "Invitation": "Lời mời", "Ready": "Sẵn sàng", "Not ready": "Chưa sẵn sàng", "Player {0}": "Người chơi {0}", "Your match is on | BAD2027": "Trận đấu bắt đầu | BAD2027",
  "You, ready": "Bạn, đã sẵn sàng", "Friend, in another window": "Bạn bè, đang ở cửa sổ khác", "Friend, ready": "Bạn bè, đã sẵn sàng", "Choosing": "Đang chọn", "Not here yet": "Chưa vào",
  "Connecting…": "Đang kết nối…", "Send the link to a friend and keep this page open.": "Gửi link cho bạn bè và giữ trang này mở.", "Opening a room…": "Đang mở phòng…",
  "{0} ms between you.": "Độ trễ {0} ms.", "Plays like a match in one hall.": "Mượt như đánh chung một sân.", "Good enough. A fast smash may jump now and then.": "Chơi ổn. Cú đập nhanh lâu lâu có thể bị giật.", "That is slow: shots will jump.": "Mạng chậm: cầu sẽ bị giật.",
  "If one of you uses a VPN, turn it off.": "Nếu ai đang bật VPN thì hãy tắt đi.", "Most of it is on your side: turn off any VPN, or try a cable.": "Chậm chủ yếu ở phía bạn: hãy tắt VPN hoặc cắm dây mạng.", "Most of it is on your friend's side: ask them to turn off any VPN.": "Chậm chủ yếu ở phía bên kia: nhắn họ tắt VPN.",
  "Copied. Send it to your friend.": "Đã chép. Gửi cho bạn bè nhé.", "Press {ok} to copy": "Bấm {ok} để chép", "Press {ok} to make a new room": "Bấm {ok} để mở phòng mới", "Copy the link": "Chép link", "Waiting for your friend": "Đang chờ bên kia",
  "The match ended while you were away.": "Trận đấu đã kết thúc khi bạn vắng mặt.", "The match ended while you were away. Nobody wins.": "Trận đấu đã kết thúc khi bạn vắng mặt. Không ai thắng.", "Your friend left the match. Nobody wins.": "Bên kia đã rời trận. Không ai thắng.",
  "The match was about to start as something changed. Press Ready again.": "Có thay đổi ngay lúc trận sắp bắt đầu. Hãy bấm Sẵn sàng lại.", "Your friend's player is not known here. Reload the page on both computers.": "Máy này không biết nhân vật của bên kia. Hãy tải lại trang trên cả hai máy.",
  "The two computers no longer agree on the match. Reload the page on both.": "Hai máy không còn khớp nhau. Hãy tải lại trang trên cả hai máy.", "{0} was away for too long. Nobody wins.": "{0} vắng mặt quá lâu. Không ai thắng.", "The connection to your friend was lost. Nobody wins.": "Mất kết nối với bên kia. Không ai thắng.",
  "{0} is in another window. Waiting {1}": "{0} đang ở cửa sổ khác. Còn chờ {1}", "{0} is back. Get ready…": "{0} đã quay lại. Chuẩn bị…", "Get ready…": "Chuẩn bị…", "Waiting for your friend…": "Đang chờ bên kia…",
  "The server does not answer. Check your connection and try again.": "Máy chủ không trả lời. Hãy kiểm tra mạng rồi thử lại.", "The server could not make a room.": "Máy chủ không mở được phòng.", "This room was opened in another tab.": "Phòng này đã được mở ở tab khác.",
  "The room does not answer. The code may be wrong, or the room closed.": "Phòng không trả lời. Có thể sai mã, hoặc phòng đã đóng.", "Your connection to the room was lost.": "Bạn đã mất kết nối với phòng.",

  // What the server says when it closes a room
  "You have made many rooms. Wait a minute.": "Bạn đã mở nhiều phòng rồi. Hãy đợi một phút.", "No rooms left today. They reset at 00:00 UTC.": "Hôm nay đã hết phòng. 7 giờ sáng (giờ Việt Nam) sẽ có lại.", "All rooms are in use. Try again in a few minutes.": "Các phòng đều đang có người. Hãy thử lại sau vài phút.",
  "This room has reached its time limit.": "Phòng này đã hết thời gian.", "The room closed because nothing happened for a while.": "Phòng đã đóng vì lâu không có hoạt động.", "This room is no longer open. Ask for a new link.": "Phòng này không còn mở. Hãy xin link mới.",
  "Your browser sent more than a match needs.": "Trình duyệt của bạn gửi quá nhiều dữ liệu nên bị ngắt.", "Your browser sent something this room does not know.": "Trình duyệt của bạn gửi dữ liệu mà phòng này không hiểu.",
  "Two players are already in this room.": "Phòng này đã đủ hai người.", "You two have different versions of the game. Reload the page on both computers.": "Hai máy đang chạy hai phiên bản khác nhau. Hãy tải lại trang trên cả hai máy.",
} as const

export type Key = keyof typeof VI
export type Lang = "en" | "vi"
export const LANGS: Record<Lang, string> = { en: "English", vi: "Tiếng Việt" }
let lang: Lang = "en", hands: Hands = "keys"
export const spoken = () => lang

const fill = (key: Key, values: (string | number)[], name: (c: string) => string) => (lang === "vi" ? VI[key] : key).replace(/\{(\w+)\}/g, (_, k: string) => /^\d$/.test(k) ? String(values[Number(k)]) : name(k))
// Two keys that do the same are an either-or, the others go together.
const joined = (c: Control, one: (cap: string) => string, gap: string): string => capsOf(c).map(one).join(c === "okOr" ? ` ${t("or")} ` : gap)
const button = (c: Control): string => { const name = BUTTONS[c]; return name ? t(name) : "" }
/** A control as it is called for the hands that play now: in plain text, and as HTML. */
export const nameOf = (c: Control): string => hands === "touch" ? button(c) : joined(c, cap => cap, " ")
export const capOf = (c: Control) => hands === "touch" ? `<b class="button-name">${button(c)}</b>` : joined(c, cap => `<kbd>${cap}</kbd>`, "")
export const t = (key: Key, ...values: (string | number)[]): string => fill(key, values, c => nameOf(c as Control))
/** The same as HTML, with its controls drawn as they look. Only for values that are safe there. */
export const rich = (key: Key, ...values: (string | number)[]) => fill(key, values, c => capOf(c as Control))
/** For a text from the server, which may be newer than this page. */
export const told = (text: string) => Object.hasOwn(VI, text) ? t(text as Key) : text
export const fixed = (n: number, digits: number) => n.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits })

// The texts and labels that stand in index.html. One with a control in it has its element to itself, and {smash}
// alone is just that control.
const ALONE = /^\{(\w+)\}$/
let fixtures: (() => void)[] | null = null
function collect() {
  const found: (() => void)[] = []
  for (const el of document.body.querySelectorAll("*")) {
    const own = el.textContent.trim(), alone = ALONE.exec(own)?.[1], text = Object.hasOwn(VI, own) ? own as Key : null
    if (!el.childElementCount && own.includes("{")) { if (alone || text) found.push(() => { el.innerHTML = text ? rich(text) : capOf(alone as Control) }) }
    else for (const node of [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE)) {
      const raw = node.nodeValue!, key = raw.trim()
      if (Object.hasOwn(VI, key)) found.push(() => { node.nodeValue = raw.replace(key, () => t(key as Key)) })
    }
    const label = el.getAttribute("aria-label")
    if (label && Object.hasOwn(VI, label)) found.push(() => el.setAttribute("aria-label", t(label as Key)))
  }
  return found
}
/** From now on the texts are in this language and name the controls of these hands. */
export function speak(to: Lang, by: Hands) {
  lang = to; hands = by; document.documentElement.lang = to
  for (const write of fixtures ??= collect()) write()
}
