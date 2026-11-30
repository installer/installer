# Extracts what the installer needs from a GitHub release API response.
#
# Prints one "tag<TAB>..." line, one "asset<TAB>name<TAB>url<TAB>digest<TAB>size"
# line per asset, and a "message<TAB>..." line when GitHub returned an error.
# Works on any JSON layout (pretty-printed or minified) and runs under mawk,
# gawk, BWK awk and busybox awk. Run it with LC_ALL=C so offsets are bytes.

{ doc = doc $0 "\n" }

function read_string(    out, ch) {
	# pos points at the opening quote.
	out = ""
	pos++
	while (pos <= len) {
		ch = substr(doc, pos, 1)
		if (ch == "\\") {
			pos++
			ch = substr(doc, pos, 1)
			if (ch == "n") ch = " "
			else if (ch == "t") ch = " "
			else if (ch == "r") ch = ""
			else if (ch == "u") { ch = "?"; pos += 4 }
			out = out ch
		} else if (ch == "\"") {
			pos++
			return out
		} else {
			out = out ch
		}
		pos++
	}
	return out
}

function read_primitive(    start, ch) {
	start = pos
	while (pos <= len) {
		ch = substr(doc, pos, 1)
		if (ch == "," || ch == "}" || ch == "]" || ch == " " || ch == "\n" || ch == "\t" || ch == "\r") break
		pos++
	}
	return substr(doc, start, pos - start)
}

function in_asset() {
	return depth == 3 && kind[1] == "o" && key[1] == "assets" && kind[2] == "a" && kind[3] == "o"
}

function take_value(value) {
	if (depth == 1 && kind[1] == "o") {
		if (key[1] == "tag_name") tag = value
		else if (key[1] == "message") message = value
	} else if (in_asset()) {
		if (key[3] == "name") a_name = value
		else if (key[3] == "browser_download_url") a_url = value
		else if (key[3] == "digest") a_digest = value
		else if (key[3] == "size") a_size = value
	}
}

END {
	len = length(doc)
	pos = 1
	depth = 0
	count = 0
	while (pos <= len) {
		c = substr(doc, pos, 1)
		if (c == "{" || c == "[") {
			depth++
			kind[depth] = (c == "{") ? "o" : "a"
			want_key[depth] = (c == "{")
			key[depth] = ""
			if (in_asset()) { a_name = ""; a_url = ""; a_digest = ""; a_size = "" }
			pos++
		} else if (c == "}" || c == "]") {
			if (c == "}" && in_asset() && a_name != "") {
				count++
				assets[count] = "asset\t" a_name "\t" a_url "\t" a_digest "\t" a_size
			}
			depth--
			pos++
		} else if (c == "\"") {
			s = read_string()
			if (kind[depth] == "o" && want_key[depth]) {
				key[depth] = s
				want_key[depth] = 0
			} else {
				take_value(s)
			}
		} else if (c == ",") {
			if (kind[depth] == "o") want_key[depth] = 1
			pos++
		} else if (c == ":" || c == " " || c == "\n" || c == "\t" || c == "\r") {
			pos++
		} else {
			v = read_primitive()
			if (v == "null") v = ""
			take_value(v)
		}
	}
	if (message != "") print "message\t" message
	if (tag != "") print "tag\t" tag
	for (i = 1; i <= count; i++) print assets[i]
}
