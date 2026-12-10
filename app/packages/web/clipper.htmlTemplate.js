module.exports = ({ htmlWebpackPlugin }) => {
  return `<!DOCTYPE html>
	<html>
	<head>
		<meta charset="utf-8" />
		<meta content="IE=edge" http-equiv="X-UA-Compatible" />
		<meta content="viewport-fit=cover, width=device-width, initial-scale=1" name="viewport" />
		<meta name="theme-color" content="#ffffff" />
		<title data-localized-title="clipperTitle">Standard Red Notes Clipper</title>
		<link rel="icon" type="image/png" sizes="32x32" href="./images/icon32.png" />
		<link rel="icon" type="image/png" sizes="32x32" href="./images/icon32-dark.png" media="(prefers-color-scheme: dark)" />
		<script src="./globals.js"></script>
		${htmlWebpackPlugin.tags.headTags}
		<link rel="stylesheet" href="./style.css" />
	</head>
	<body></body>
	</html>`
}
