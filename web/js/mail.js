// هدوء: بناء بريد التواصل وقت التشغيل بدل ما يكون نصًا صريحًا في الصفحة
(function () {
  var user = ["mahmoed", "ashour", "987"].join("");
  var host = ["gmail", "com"].join(".");
  var address = user + "@" + host;
  var links = document.querySelectorAll("[data-mail]");
  for (var i = 0; i < links.length; i++) {
    links[i].textContent = address;
    links[i].setAttribute("href", "mailto:" + address);
  }
})();
