#!/bin/sh
# D83: Asan Zeman in Tomcat 11 on Java 26. Copy to $CATALINA_BASE/bin/setenv.sh (Tomcat reads it at start).
# One Tomcat per VM, with one application: asanzeman.war installed as webapps/ROOT.war.

# Java 26: the application needs it, and its preview features (D9, D25)
JAVA_HOME=/opt/java/jdk-26
export JAVA_HOME

# D84: this VM's configuration file (template: config/application.properties). Everything not in it is built into
# the war. The application stops at start if the file is not found.
ASANZEMAN_CONFIG=/etc/asanzeman/application.properties
export ASANZEMAN_CONFIG

# --enable-preview      the code uses a Java 26 preview feature; without it Tomcat cannot load the application
# file.encoding         Persian text in logs and SMS
CATALINA_OPTS="$CATALINA_OPTS --enable-preview -Xms512m -Xmx2g -Dfile.encoding=UTF-8"
export CATALINA_OPTS
