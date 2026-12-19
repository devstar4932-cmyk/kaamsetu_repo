package in.kaamsetu.controller;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;

/**
 * Serves the React 19 Vite SPA index.html for client-side routes when deployed
 * as a unified Docker + Cloud Run container.
 */
@Controller
public class SpaForwardController {

  @RequestMapping(value = "/{path:[^\\.]*}")
  public String forwardRoot() {
    return "forward:/index.html";
  }
}
